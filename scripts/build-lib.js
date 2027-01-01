#!/usr/bin/env node
// scripts/build-lib.js — pure-ish helpers extracted from build.js (#13)
// so the build's logic can be unit-tested with node:test without running
// a full build (build.js executes on require). build.js requires this
// module; behaviour and output are unchanged by the extraction. The
// validation and writing-list contracts pinned here must stay in sync
// with their browser counterparts (scripts/writing-helpers.js sort).

const fs = require("fs");
const path = require("path");

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Text-node escaping for build-time rendered markup (#10): titles/excerpts
// must not be able to break out of their nodes with &, <, >.
function escapeText(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// Build-time writing list for dist/index.html (#10): every non-draft post
// linked without JS (crawlers + no-JS visitors), replaced at runtime by
// renderMonth() when JS runs. Sort parity with script.js
// loadWritings()/sortEntries() is load-bearing — pinned first, then order
// (only when both entries have one), then newest date; months newest-first;
// drafts and empty months excluded. Keep the two implementations in sync
// (the #13 unit tests pin this order on both sides).
function buildWritingListHtml(manifest) {
  const parseDate = (d) => {
    const [mm, dd, yyyy] = d.split("-").map(Number);
    return new Date(Date.UTC(yyyy, mm - 1, dd));
  };
  const months = manifest
    .map(({ folder, posts }) => ({
      folder,
      entries: posts
        .filter((post) => !post.draft)
        .slice()
        .sort((a, b) => {
          if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
          if (a.order != null && b.order != null) return a.order - b.order;
          if (a.order != null) return -1;
          if (b.order != null) return 1;
          return parseDate(b.date) - parseDate(a.date);
        }),
    }))
    .filter(({ entries }) => entries.length > 0)
    .sort((a, b) => b.folder.localeCompare(a.folder));

  return months
    .map(({ folder, entries }) => {
      const [yyyy, mm] = folder.split("-");
      const label = `${MONTH_NAMES[Number(mm) - 1]} ${yyyy}`;
      const items = entries
        .map(
          (entry, i) => `                    <li>
                        <a href="${escapeAttr(`writings/${folder}/${entry.file}`)}" class="post-link" data-entry-index="${i}">${escapeText(entry.title)}</a>
                        <span class="date">${escapeText(entry.date)}</span>
                        <p class="excerpt">${escapeText(entry.excerpt)}</p>
                    </li>`,
        )
        .join("");
      return `                <section class="writing-month">
                    <h2>${label}</h2>
                    <ul>${items}
                    </ul>
                </section>`;
    })
    .join("\n");
}

function buildPostJsonLd({ title, description, url, datePublishedIso, ogImage }, personId) {
  // JSON.stringify does the escaping. Do NOT pre-escape strings first:
  // that double-escapes quotes/backslashes in the emitted JSON-LD.
  // The </script guard prevents a title/excerpt containing "</script>"
  // from terminating the inline <script> block in post-template.html.
  const json = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    image: ogImage,
    datePublished: datePublishedIso,
    dateModified: datePublishedIso,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: { "@id": personId },
    publisher: {
      "@type": "Person",
      "@id": personId,
      name: "Owen McGrath",
    },
  });
  return json.replace(/<\//g, "<\\/");
}

function postDateToIso(mmddyyyy) {
  const [mm, dd, yyyy] = mmddyyyy.split("-").map(Number);
  return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function fileBase(file) {
  return file.replace(/\.[^.]+$/, "");
}

function findOgImage(folder, file, root, domain) {
  const base = path.join(root, "content", folder, `${fileBase(file)}.og`);
  const urlFor = (ext) => `${domain}/content/${folder}/${fileBase(file)}.og${ext}`;
  // Generated .og.jpg wins (#15): it is regenerated from the manifest on
  // every build, so a stale hand-made .og.{png,jpeg,webp} must not shadow
  // fresh titles. Hand-made assets are still used when no generated card
  // exists (build-og.js skips generation for those unless --force).
  const generated = base + ".jpg";
  if (fs.existsSync(generated)) {
    const shadowed = [".png", ".jpeg", ".webp"]
      .map((ext) => base + ext)
      .filter((p) => fs.existsSync(p))
      .map((p) => path.relative(root, p));
    if (shadowed.length > 0) {
      console.warn(
        `  warning: hand-made OG asset(s) shadowed by generated ${path.relative(root, generated)}: ${shadowed.join(", ")} — delete them or regenerate with --force to replace the card`,
      );
    }
    return { path: generated, url: urlFor(".jpg"), alt: null };
  }
  for (const ext of [".png", ".jpeg", ".webp"]) {
    const candidate = base + ext;
    if (fs.existsSync(candidate)) {
      return { path: candidate, url: urlFor(ext), alt: null };
    }
  }
  return null;
}

// Fail-fast manifest/content validation (#9): aggregate every problem and
// exit non-zero BEFORE any output is written (in production this runs
// before dist/ is wiped), so a broken manifest can never ship a partial
// site. Drafts are validated too — structural errors in a draft are author
// mistakes, not intentional omissions. Kept a plain function returning an
// errors array so the #13 test layer can unit-test it once extracted.
function validateManifest(manifest, root) {
  const errors = [];
  if (!Array.isArray(manifest)) {
    return ["writings-manifest: expected an array of { folder, posts }"];
  }
  const seen = new Set();
  for (const month of manifest) {
    const folder = month?.folder;
    if (typeof folder !== "string" || !/^\d{4}-\d{2}$/.test(folder)) {
      errors.push(`manifest: folder ${JSON.stringify(folder)} must match YYYY-MM`);
      continue;
    }
    if (!Array.isArray(month.posts)) {
      errors.push(`${folder}: posts must be an array`);
      continue;
    }
    for (const post of month.posts) {
      const label = `${folder}/${post?.file || "(missing file)"}`;
      for (const field of ["file", "title", "date", "excerpt"]) {
        if (typeof post?.[field] !== "string" || !post[field].trim()) {
          errors.push(`${label}: missing or empty required field "${field}"`);
        }
      }
      if (typeof post?.file === "string" && post.file) {
        const key = `${folder}/${post.file}`;
        if (seen.has(key)) errors.push(`${key}: duplicate manifest entry`);
        seen.add(key);
      }
      // Date must be a real MM-DD-YYYY calendar date in the folder's month.
      if (typeof post?.date === "string" && post.date.trim()) {
        const m = post.date.match(/^(\d{2})-(\d{2})-(\d{4})$/);
        if (!m) {
          errors.push(`${label}: date "${post.date}" must match MM-DD-YYYY`);
        } else {
          const [, mm, dd, yyyy] = m;
          const d = new Date(Date.UTC(+yyyy, +mm - 1, +dd));
          const isReal =
            d.getUTCFullYear() === +yyyy &&
            d.getUTCMonth() === +mm - 1 &&
            d.getUTCDate() === +dd;
          if (!isReal) {
            errors.push(`${label}: date "${post.date}" is not a real calendar date`);
          } else if (`${yyyy}-${mm}` !== folder) {
            errors.push(
              `${label}: date "${post.date}" does not fall in folder "${folder}"`,
            );
          }
        }
      }
      if (typeof post?.file !== "string" || !post.file) continue;
      const fragmentPath = path.join(root, "content", folder, post.file);
      if (!fs.existsSync(fragmentPath)) {
        errors.push(`${label}: fragment not found at content/${folder}/${post.file}`);
        continue;
      }
      const fragment = fs.readFileSync(fragmentPath, "utf8");
      // Fragments are body-only: the template supplies html/head/body and
      // the <h1> title. <header> must not match — [\s>] after the name.
      if (/<(html|head|body|h1)[\s>]/i.test(fragment)) {
        errors.push(
          `${label}: fragment contains <html>/<head>/<body>/<h1> — template supplies structure and title`,
        );
      }
      for (const imgTag of fragment.matchAll(/<img\b[^>]*>/gi)) {
        const tag = imgTag[0];
        const src = (tag.match(/\bsrc="([^"]+)"/) || [])[1];
        const alt = (tag.match(/\balt="([^"]*)"/) || [])[1];
        if (alt === undefined || !alt.trim()) {
          errors.push(`${label}: <img src="${src || "?"}"> missing non-empty alt`);
        }
        if (src && !/^(https?:|data:|\/)/i.test(src)) {
          const imgPath = path.join(path.dirname(fragmentPath), src);
          if (!fs.existsSync(imgPath)) {
            errors.push(`${label}: <img src="${src}"> not found beside fragment`);
          }
        }
      }
    }
  }
  return errors;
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

// /llms.txt (#50, https://llmstxt.org/): a plain-text index an AI agent
// can read instead of scraping the JS-driven UI. Bio + links from
// site-config, then every non-draft post (newest first, same order as
// buildWritingListHtml) with title, ISO date, excerpt and absolute URL.
// Index only — no Markdown copies of posts (decision gate 2 on #50).
// Plain text, so no HTML escaping; newlines in fields are collapsed so a
// stray one can't break the list structure.
// Every non-draft post, newest first across the whole site (folder, then
// the month's own pinned/order/date rule), mirroring the home page's
// reading order. Shared by llms.txt and llms-full.txt.
function publishedPostsNewestFirst(manifest) {
  const parseDate = (d) => {
    const [mm, dd, yyyy] = d.split("-").map(Number);
    return new Date(Date.UTC(yyyy, mm - 1, dd));
  };
  const posts = [];
  for (const { folder, posts: entries } of manifest) {
    for (const post of entries) {
      if (post.draft) continue;
      posts.push({ folder, ...post });
    }
  }
  // Newest first across the whole site (folder, then the month's own
  // pinned/order/date rule), mirroring the home page's reading order.
  const monthOrder = (a, b) => b.folder.localeCompare(a.folder);
  posts.sort((a, b) => {
    const m = monthOrder(a, b);
    if (m !== 0) return m;
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    if (a.order != null && b.order != null) return a.order - b.order;
    if (a.order != null) return -1;
    if (b.order != null) return 1;
    return parseDate(b.date) - parseDate(a.date);
  });

  return posts;
}

function buildLlmsTxt(manifest, config) {
  const oneLine = (s) => String(s).replace(/\s+/g, " ").trim();
  const domain = config.domain;
  const posts = publishedPostsNewestFirst(manifest);

  const lines = [
    "# Owen McGrath",
    "",
    `> ${oneLine(config.bioDescription)}`,
    "",
    `This file is a plain-text index of owencmcgrath.com for AI agents and LLMs. For everything in one fetch (the résumé as text and the full text of every article), read ${domain}/llms-full.txt instead.`,
    "",
    "## About",
    "",
    `- [Full site text](${domain}/llms-full.txt): About, résumé and every article in one file`,
    `- [Home](${domain}/): About page and list of writing`,
    `- [Résumé (PDF)](${domain}/owen-mcgrath-resume.pdf): Work history and skills`,
    "- [LinkedIn](https://www.linkedin.com/in/owencmcgrath)",
    "- [Goodreads](https://www.goodreads.com/owencmcgrath): What Owen reads",
    "",
    "## Writing",
    "",
    ...posts.map(
      (p) =>
        `- [${oneLine(p.title)}](${domain}/writings/${p.folder}/${p.file}) (${postDateToIso(p.date)}): ${oneLine(p.excerpt)}`,
    ),
    "",
  ];
  return lines.join("\n");
}

const HTML_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘",
  ldquo: "“", rdquo: "”",
};

function decodeHtmlEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([A-Za-z]+);/g, (whole, name) => (name in HTML_ENTITIES ? HTML_ENTITIES[name] : whole));
}

// Fragment HTML -> readable Markdown for /llms-full.txt (#50 follow-up).
// Agents (ChatGPT in particular) often won't open links they find inside
// a fetched file, and read PDFs unreliably, so llms-full.txt carries every
// article's full text in the one file. Handles exactly what content/
// fragments use: <p>, <h2>-<h4>, <em>/<strong>/<code>, <a>, lists,
// <blockquote>, <br>, footnote refs (<sup><a>N</a></sup> -> [^N]) and the
// <ol class="footnotes"> list ([^N]: text (url)). Script/style blocks and
// back-reference arrows are dropped; .book-isbn widgets become "ISBN: …".
// Regex-based on purpose: fragments are self-authored and simple, and the
// build has no HTML parser dependency.
// The About tab's write-ups live in index.html between these markers
// (single source for the page and llms-full.txt).
function extractAboutHtml(indexHtml) {
  const m = String(indexHtml).match(/<!--\s*ABOUT:START[\s\S]*?-->([\s\S]*?)<!--\s*ABOUT:END\s*-->/);
  return m ? m[1] : "";
}

function fragmentToMarkdown(html) {
  let s = String(html)
    .replace(/^\s*<!--[\s\S]*?-->\s*/, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // ISBN copy widgets -> a plain line an agent can use.
  s = s.replace(
    /<div[^>]*\bclass="[^"]*\bbook-isbn\b[^"]*"[^>]*>[\s\S]*?<code>\s*([\dXx-]+)\s*<\/code>[\s\S]*?<\/div>/gi,
    (_, isbn) => `<p>ISBN: ${isbn}</p>`,
  );

  // Footnote list -> [^N]: text (url). Done before generic links/lists.
  s = s.replace(/<ol[^>]*\bclass="[^"]*\bfootnotes\b[^"]*"[^>]*>([\s\S]*?)<\/ol>/gi, (_, items) => {
    const notes = [];
    items.replace(/<li[^>]*\bid="fn(\d+)"[^>]*>([\s\S]*?)<\/li>/gi, (__, n, body) => {
      const cleaned = body.replace(/<a[^>]*href="#fnref\d+"[^>]*>[\s\S]*?<\/a>/gi, "");
      notes.push(`<p>[^${n}]: ${cleaned}</p>`);
      return "";
    });
    return `<h2>Notes</h2>${notes.join("")}`;
  });

  // Footnote references.
  s = s.replace(/<sup\b[^>]*>\s*<a[^>]*href="#fn(\d+)"[^>]*>[\s\S]*?<\/a>\s*<\/sup\s*>/gi, "[^$1]");

  // Inline formatting.
  const inlineText = (t) => t.replace(/\s+/g, " ").trim();
  s = s.replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a\s*>/gi, (_, href, text) => {
    const label = inlineText(text.replace(/<[^>]+>/g, ""));
    if (!label) return "";
    if (href.startsWith("#")) return label;
    return `[${label}](${href})`;
  });
  s = s
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_, __, t) => `*${inlineText(t)}*`)
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_, __, t) => `**${inlineText(t)}**`)
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code\s*>/gi, (_, t) => `\`${inlineText(t)}\``)
    .replace(/<br\s*\/?>/gi, "\n");

  // Blocks: each becomes its own paragraph.
  s = s
    .replace(/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_, lvl, t) => `\n\n${"#".repeat(Number(lvl))} ${inlineText(t)}\n\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi, (_, t) => `\n- ${inlineText(t.replace(/<[^>]+>/g, " "))}`)
    .replace(/<\/?(ul|ol)\b[^>]*>/gi, "\n\n")
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote\s*>/gi, (_, t) => `\n\n> ${inlineText(t.replace(/<[^>]+>/g, " "))}\n\n`)
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi, (_, t) => `\n\n${inlineText(t)}\n\n`)
    .replace(/<[^>]+>/g, " ");

  return decodeHtmlEntities(s)
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .filter(Boolean)
        .join("\n"),
    )
    .filter(Boolean)
    .join("\n\n");
}

// /llms-full.txt (#50 follow-up, llmstxt.org convention): everything an
// agent needs in ONE fetch — bio, links, the résumé as text (from
// content/resume.md, kept in sync with the PDF by build.js), the About
// tab's role write-ups when given (aboutHtml), then every
// non-draft post in full, newest first (same order as llms.txt).
function buildLlmsFullTxt(manifest, config, { readFragment, resumeMarkdown, aboutHtml = "" }) {
  const oneLine = (t) => String(t).replace(/\s+/g, " ").trim();
  const domain = config.domain;
  const posts = publishedPostsNewestFirst(manifest);
  const resume = String(resumeMarkdown)
    .replace(/^\s*<!--[\s\S]*?-->\s*/, "")
    .replace(/^# .*\n+/, "")
    .trim();
  const sections = [
    "# Owen McGrath: full site text",
    `> ${oneLine(config.bioDescription)}`,
    `This single file contains the complete public content of ${domain.replace(/^https?:\/\//, "")}: the About page, the résumé as text, and the full text of every published article. It is generated from the site's source on every deploy, so it is always current. A shorter index is at ${domain}/llms.txt.`,
    "## About",
    "Owen McGrath is a Technical Program Manager on the Reporting & Automation team at First National Bank of Omaha. He is interested in finance, economics, cognition, and anything with a powertrain.",
    [
      `- Website: ${domain}/`,
      `- Résumé (PDF): ${domain}/owen-mcgrath-resume.pdf`,
      "- LinkedIn: https://www.linkedin.com/in/owencmcgrath",
      "- Goodreads: https://www.goodreads.com/owencmcgrath",
    ].join("\n"),
    ...(aboutHtml
      ? [
          "## Experience, in Owen's words",
          "From the About tab of the site: a short write-up of each role.",
          fragmentToMarkdown(aboutHtml).replace(/^(#{1,4}) /gm, "#$1 "),
        ]
      : []),
    "## Résumé",
    resume.replace(/^(#{1,5}) /gm, "#$1 "),
    "## Writing",
    posts
      .map((p) => `- ${oneLine(p.title)} (${postDateToIso(p.date)}): ${domain}/writings/${p.folder}/${p.file}`)
      .join("\n"),
    ...posts.map((p) => {
      const body = fragmentToMarkdown(readFragment(p.folder, p.file)).replace(/^(#{1,4}) /gm, "##$1 ");
      return [
        `### ${oneLine(p.title)}`,
        `Published ${postDateToIso(p.date)} · ${domain}/writings/${p.folder}/${p.file}`,
        `> ${oneLine(p.excerpt)}`,
        body,
      ].join("\n\n");
    }),
  ];
  return sections.join("\n\n") + "\n";
}

module.exports = {
  escapeAttr,
  escapeText,
  MONTH_NAMES,
  buildWritingListHtml,
  buildPostJsonLd,
  postDateToIso,
  fileBase,
  findOgImage,
  validateManifest,
  buildSitemap,
  buildLlmsTxt,
  buildLlmsFullTxt,
  fragmentToMarkdown,
  extractAboutHtml,
  publishedPostsNewestFirst,
};
