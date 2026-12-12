#!/usr/bin/env node
// Generates per-article narration MP3s with the Speechify API:
//   POST https://api.speechify.ai/v1/audio/speech  (Bearer key)
//        { input, voice_id, model, output_format }
//     -> { audio_data: "<base64 mp3>", ... }
//
// Output: content/<folder>/<slug>.narration.mp3 (+ .narration.json
// sidecar with the source hash), next to each fragment — mirroring
// the generated-but-tracked .og.jpg covers. build.js production copy
// already ships non-HTML files under content/ to dist/, and the
// runtime player (scripts/narration.js) derives the same path from
// the article key, so no build.js wiring is needed for the audio.
//
// The API key is a BUILD-TIME-ONLY secret: it must never reach the
// browser (this is a static site with no backend). Set it in the
// environment or a gitignored .env file:
//   SPEECHIFY_API_KEY=sk_... npm run narration
// Optional overrides: SPEECHIFY_VOICE_ID (default "dorian"),
// SPEECHIFY_MODEL (default "simba-3.5"), SPEECHIFY_OUTPUT_FORMAT
// (default "mp3_24000_64"; "mp3" sends audio_format instead).
//
// Caching: a post is regenerated only when its extracted text, voice,
// model, or format changes (sha256 in the sidecar). Without a key the
// script warns and skips — committed MP3s are reused as-is, so CI
// (which has no key) still builds. Pass --dry-run to print the
// extraction/chunking plan without any API calls.

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync, spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
// SPEECHIFY_API_URL override exists for region pinning
// (https://eu.api.speechify.ai/v1/audio/speech) and local mock tests.
const API_URL =
  process.env.SPEECHIFY_API_URL || "https://api.speechify.ai/v1/audio/speech";
const CHUNK_LIMIT = 1800; // API allows 2000 spoken chars per request.
const DRY_RUN = process.argv.includes("--dry-run");

const VOICE_ID = process.env.SPEECHIFY_VOICE_ID || "dorian";
const MODEL = process.env.SPEECHIFY_MODEL || "simba-3.5";
const OUTPUT_FORMAT = process.env.SPEECHIFY_OUTPUT_FORMAT || "mp3_24000_64";

// Minimal .env loader (gitignored): fills only unset variables.
function loadEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key] == null) {
      process.env[key] = raw.trim().replace(/^["']|["']$/g, "");
    }
  }
}
loadEnvFile();
const API_KEY = process.env.SPEECHIFY_API_KEY || null;

const writingsManifest = require("./writings-manifest.js");

function fileBase(file) {
  return file.replace(/\.[^.]+$/, "");
}

function stripLeadingComment(text) {
  const match = text.match(/^\s*<!--[\s\S]*?-->\s*\n([\s\S]*)$/);
  return match ? match[1].trim() : text.trim();
}

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
};

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([A-Za-z]+);/g, (whole, name) =>
      name in NAMED_ENTITIES ? NAMED_ENTITIES[name] : whole,
    );
}

// Fragment HTML -> speakable paragraphs. Script/style blocks,
// footnote-reference markers (<sup>), ISBN widgets (.book-isbn rows),
// and bare ISBN numbers are dropped — digit strings are miserable to
// listen to; footnote texts at the end of the article are kept and
// read last.
function extractText(html, title) {
  const paragraphs = stripLeadingComment(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi, " ")
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup\b[^>]*>/gi, " ")
    .replace(/<div[^>]*\bclass="[^"]*\bbook-isbn\b[^"]*"[\s\S]*?<\/div>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|blockquote|div|pre|ol|ul)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const body = decodeEntities(paragraphs)
    // Bare ISBNs that survive tag-stripping (inline mentions, codes):
    // labelled forms first, then plain ISBN-13 shapes.
    .replace(/\bISBN(?:-1[03])?\s*:?\s*(?:97[89][-\s]?)?(?:\d[-\s]?){9,12}[\dXx]\b/gi, " ")
    .replace(/\b97[89](?:[-\s]?\d){10}\b/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
  return `${title}\n\n${body}`;
}

// Greedy packing under the per-request limit: whole paragraphs first,
// then sentences, then a hard split for any pathological remainder.
function chunkText(text, limit = CHUNK_LIMIT) {
  const chunks = [];
  let current = "";
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };
  const add = (piece) => {
    if (!piece) return;
    if (current && current.length + 1 + piece.length > limit) push();
    current = current ? `${current} ${piece}` : piece;
  };
  for (const paragraph of text.split("\n\n")) {
    if (paragraph.length <= limit) {
      add(paragraph);
      continue;
    }
    push();
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
      if (sentence.length <= limit) {
        add(sentence);
      } else {
        push();
        for (let i = 0; i < sentence.length; i += limit) {
          chunks.push(sentence.slice(i, i + limit).trim());
        }
      }
    }
    push();
  }
  push();
  return chunks;
}

function sourceHash(text) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ text, voice: VOICE_ID, model: MODEL, outputFormat: OUTPUT_FORMAT }))
    .digest("hex");
}

async function synthesize(chunk) {
  const body = {
    input: chunk,
    voice_id: VOICE_ID,
    model: MODEL,
    language: "en-US",
  };
  if (OUTPUT_FORMAT === "mp3") body.audio_format = "mp3";
  else body.output_format = OUTPUT_FORMAT;

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Speechify API ${res.status}: ${detail}`);
  }
  const json = await res.json();
  return Buffer.from(json.audio_data, "base64");
}

// Each chunk is a complete MP3 (with its own ID3v2 header). Prefer
// ffmpeg's concat demuxer (stream copy) for one well-formed file
// with accurate total duration; fall back to ID3-stripped raw frame
// concatenation, which browsers also play.
function stripId3(buffer) {
  if (buffer.length < 10 || buffer.toString("ascii", 0, 3) !== "ID3") {
    return buffer;
  }
  const size =
    ((buffer[6] & 0x7f) << 21) |
    ((buffer[7] & 0x7f) << 14) |
    ((buffer[8] & 0x7f) << 7) |
    (buffer[9] & 0x7f);
  const footer = buffer[5] & 0x10 ? 10 : 0;
  return buffer.subarray(10 + size + footer);
}

let hasFfmpeg = null;
function concatMp3s(buffers, outPath) {
  if (hasFfmpeg === null) {
    hasFfmpeg = !spawnSync("ffmpeg", ["-version"]).error;
  }
  if (hasFfmpeg && buffers.length > 1) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "narration-"));
    try {
      const list = buffers
        .map((buffer, i) => {
          const name = `chunk-${String(i).padStart(3, "0")}.mp3`;
          fs.writeFileSync(path.join(dir, name), buffer);
          return `file '${name}'`;
        })
        .join("\n");
      fs.writeFileSync(path.join(dir, "list.txt"), list);
      execFileSync(
        "ffmpeg",
        ["-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", outPath],
        { cwd: dir, stdio: "ignore" },
      );
      return;
    } catch {
      // Fall through to raw concatenation.
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  fs.writeFileSync(outPath, Buffer.concat(buffers.map(stripId3)));
}

async function main() {
  let generated = 0;
  let cached = 0;
  let skipped = 0;
  let failed = 0;

  for (const { folder, posts } of writingsManifest) {
    for (const post of posts) {
      if (post.draft) continue;
      const label = `${folder}/${fileBase(post.file)}`;
      const srcPath = path.join(ROOT, "content", folder, post.file);
      if (!fs.existsSync(srcPath)) {
        console.warn(`Skipping ${label}: no fragment at ${srcPath}`);
        skipped++;
        continue;
      }

      const text = extractText(fs.readFileSync(srcPath, "utf8"), post.title);
      const chunks = chunkText(text);
      const hash = sourceHash(text);
      const mp3Path = path.join(ROOT, "content", folder, `${fileBase(post.file)}.narration.mp3`);
      const sidecarPath = path.join(ROOT, "content", folder, `${fileBase(post.file)}.narration.json`);

      let upToDate = false;
      if (fs.existsSync(mp3Path) && fs.existsSync(sidecarPath)) {
        try {
          upToDate = JSON.parse(fs.readFileSync(sidecarPath, "utf8")).hash === hash;
        } catch {
          upToDate = false;
        }
      }
      if (upToDate) {
        console.log(`Narration cached: ${label} (${chunks.length} chunk(s) on disk)`);
        cached++;
        continue;
      }
      if (DRY_RUN) {
        console.log(
          `Would narrate ${label}: ${text.length} chars in ${chunks.length} chunk(s) ` +
            `[voice=${VOICE_ID} model=${MODEL} format=${OUTPUT_FORMAT}]`,
        );
        skipped++;
        continue;
      }
      if (!API_KEY) {
        console.warn(
          `Skipping narration for ${label}: SPEECHIFY_API_KEY is not set ` +
            `(run: SPEECHIFY_API_KEY=sk_... npm run narration)`,
        );
        skipped++;
        continue;
      }

      try {
        const buffers = [];
        for (const [i, chunk] of chunks.entries()) {
          buffers.push(await synthesize(chunk));
          console.log(`  ${label} chunk ${i + 1}/${chunks.length} (${chunk.length} chars)`);
        }
        concatMp3s(buffers, mp3Path);
        fs.writeFileSync(
          sidecarPath,
          `${JSON.stringify(
            {
              hash,
              voice_id: VOICE_ID,
              model: MODEL,
              output_format: OUTPUT_FORMAT,
              characters: text.length,
              chunks: chunks.length,
              generated_at: new Date().toISOString(),
            },
            null,
            2,
          )}\n`,
        );
        console.log(`Wrote content/${folder}/${fileBase(post.file)}.narration.mp3`);
        generated++;
      } catch (err) {
        console.error(`Narration failed for ${label}: ${err.message}`);
        failed++;
      }
    }
  }

  console.log(
    `Done. ${generated} generated, ${cached} cached, ${skipped} skipped${failed ? `, ${failed} FAILED` : ""}.`,
  );
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
