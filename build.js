#!/usr/bin/env node
// Generates static post pages at writings/<folder>/<file> from raw content
// fragments in content/<folder>/<file>, using post-template.html and the
// metadata in scripts/writings-manifest.js. Also regenerates sitemap.xml.
//
// Run this after adding or editing any post, before deploying:
//   node build.js

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = __dirname;
const DOMAIN = "https://owencmcgrath.com";
const PERSON_ID = `${DOMAIN}/#person`;
const FALLBACK_OG_IMAGE = `${DOMAIN}/images/headshot-og.jpg`;
const FALLBACK_OG_IMAGE_ALT = "Portrait of Owen McGrath";

const writingsManifest = require("./scripts/writings-manifest.js");
const template = fs.readFileSync(path.join(ROOT, "post-template.html"), "utf8");

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeJsonLd(str) {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

function postDateToIso(mmddyyyy) {
  const [mm, dd, yyyy] = mmddyyyy.split("-").map(Number);
  return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function fileBase(file) {
  return file.replace(/\.[^.]+$/, "");
}

function findOgImage(folder, file) {
  const exts = [".png", ".jpg", ".jpeg", ".webp"];
  const base = path.join(ROOT, "content", folder, `${fileBase(file)}.og`);
  for (const ext of exts) {
    const candidate = base + ext;
    if (fs.existsSync(candidate)) {
      return {
        path: candidate,
        url: `${DOMAIN}/content/${folder}/${fileBase(file)}.og${ext}`,
        alt: null,
      };
    }
  }
  return null;
}

function findAudio(folder, file) {
  const candidate = path.join(ROOT, "content", folder, `${fileBase(file)}.mp3`);
  if (fs.existsSync(candidate)) {
    return {
      path: candidate,
      url: `content/${folder}/${fileBase(file)}.mp3`,
    };
  }
  return null;
}

function getAudioDuration(filePath) {
  try {
    const output = execSync(
      `ffprobe -v error -show_entries format=duration -of csv=p=0 "${filePath}"`,
    );
    const seconds = parseFloat(output.toString().trim());
    if (!Number.isFinite(seconds)) return null;
    return Math.max(1, Math.ceil(seconds / 60)); // whole minutes, rounded up, min 1
  } catch (err) {
    console.warn(`  ffprobe unavailable or failed for ${filePath}: ${err.message}`);
    return null; // fail gracefully — client-side loadedmetadata is the fallback
  }
}

function buildPostJsonLd({ title, description, url, datePublishedIso, ogImage }) {
  const image = escapeJsonLd(ogImage);
  const headline = escapeJsonLd(title);
  const desc = escapeJsonLd(description);
  const urlEsc = escapeJsonLd(url);
  const datePub = escapeJsonLd(datePublishedIso);
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": headline,
    "description": desc,
    "image": image,
    "datePublished": datePub,
    "dateModified": datePub,
    "mainEntityOfPage": { "@type": "WebPage", "@id": urlEsc },
    "author": { "@id": PERSON_ID },
    "publisher": {
      "@type": "Person",
      "@id": PERSON_ID,
      "name": "Owen McGrath",
    },
  });
}

let built = 0;
const sitemapEntries = [
  {
    loc: `${DOMAIN}/`,
    changefreq: "monthly",
    priority: "1.0",
    lastmod: null,
  },
];

for (const month of writingsManifest) {
  const { folder, posts } = month;

  for (const post of posts) {
    if (post.draft) continue;

    const srcPath = path.join(ROOT, "content", folder, post.file);
    if (!fs.existsSync(srcPath)) {
      console.warn(`Skipping ${folder}/${post.file}: no file at ${srcPath}`);
      continue;
    }

    const bodyHtml = fs.readFileSync(srcPath, "utf8").trim();
    const url = `${DOMAIN}/writings/${folder}/${post.file}`;
    const description = escapeAttr(post.excerpt || "A post by Owen McGrath.");
    const title = escapeAttr(post.title);
    const datePublishedIso = postDateToIso(post.date);
    const backHref = `../../index.html?openPost=${folder}:${post.file}`;

    const og = findOgImage(folder, post.file);
    let ogImageUrl = FALLBACK_OG_IMAGE;
    let ogImageAlt = FALLBACK_OG_IMAGE_ALT;
    if (og) {
      ogImageUrl = og.url;
      ogImageAlt = escapeAttr(`Cover image for: ${post.title}`);
      console.log(`  og image: ${path.relative(ROOT, og.path)}`);
    }

    const audio = findAudio(folder, post.file);
    let audioPlayerHtml = "";
    if (audio) {
      const durationMinutes = getAudioDuration(audio.path);
      const durationLabel = durationMinutes ? `${durationMinutes} min` : "";
      audioPlayerHtml = `
        <div class="audio-player" data-duration-min="${durationLabel}">
            <button type="button" class="audio-player-btn" aria-label="Play voiceover">
                <span class="audio-player-progress"></span>
                <span class="audio-player-icon"
                    ><svg class="icon-play" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 1.2 L10.5 6 L2.5 10.8 Z" /></svg
                    ><svg class="icon-pause" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><rect x="2" y="1.2" width="3" height="9.6" /><rect x="7" y="1.2" width="3" height="9.6" /></svg
                ></span>
                <span class="audio-player-text"><span class="audio-player-min">${escapeAttr(durationLabel)}</span><span class="audio-player-left">left</span></span>
            </button>
            <audio preload="metadata">
                <source src="../../${audio.url}">
            </audio>
        </div>`;
      console.log(`  audio: ${path.relative(ROOT, audio.path)} (${durationLabel || "duration unknown, using client fallback"})`);
    }

    const jsonLd = buildPostJsonLd({
      title: post.title,
      description: post.excerpt || "A post by Owen McGrath.",
      url,
      datePublishedIso,
      ogImage: ogImageUrl,
    });

    const page = template
      .split("{{TITLE}}")
      .join(title)
      .split("{{DATE}}")
      .join(escapeAttr(post.date))
      .split("{{DESCRIPTION}}")
      .join(description)
      .split("{{URL}}")
      .join(url)
      .split("{{BACK_HREF}}")
      .join(backHref)
      .split("{{OG_IMAGE}}")
      .join(ogImageUrl)
      .split("{{OG_IMAGE_ALT}}")
      .join(ogImageAlt)
      .split("{{JSON_LD}}")
      .join(jsonLd)
      .split("{{BODY}}")
      .join(bodyHtml)
      .split("{{AUDIO_PLAYER}}")
      .join(audioPlayerHtml)
      .split("{{FOLDER}}")
      .join(folder)
      .split("{{FILE}}")
      .join(post.file);

    const outDir = path.join(ROOT, "writings", folder);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, post.file), page);
    built++;
    console.log(`Built writings/${folder}/${post.file}`);

    sitemapEntries.push({
      loc: url,
      lastmod: datePublishedIso,
      changefreq: "monthly",
      priority: "0.8",
    });
  }
}

function buildSitemap(entries) {
  const urls = entries
    .map((e) => {
      const lines = [`    <loc>${e.loc}</loc>`];
      if (e.lastmod) lines.push(`    <lastmod>${e.lastmod}</lastmod>`);
      lines.push(`    <changefreq>${e.changefreq}</changefreq>`);
      lines.push(`    <priority>${e.priority}</priority>`);
      return `  <url>\n${lines.join("\n")}\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8" ?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

fs.writeFileSync(path.join(ROOT, "sitemap.xml"), buildSitemap(sitemapEntries));
console.log(`Wrote sitemap.xml (${sitemapEntries.length} entries)`);

console.log(`Done. ${built} page(s) built.`);
