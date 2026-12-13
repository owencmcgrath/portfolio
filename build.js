#!/usr/bin/env node
// Generates static post pages at writings/<folder>/<file> from raw content
// fragments in content/<folder>/<file>, using post-template.html and the
// metadata in scripts/writings-manifest.js. Also regenerates sitemap.xml.
//
// Run `node build.js` to generate pages in the source tree for local preview.
// Run `npm run build` to also generate responsive images and publish to dist/.

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const production = process.argv.includes("--production");
const OUTPUT = production ? path.join(ROOT, "dist") : ROOT;
const DOMAIN = "https://www.owencmcgrath.com";
const PERSON_ID = `${DOMAIN}/#person`;
const FALLBACK_OG_IMAGE = `${DOMAIN}/images/og-portfolio.jpg`;
const FALLBACK_OG_IMAGE_ALT = "Owen McGrath wordmark with a slashed zero";
const OG_IMAGE_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const writingsManifest = require("./scripts/writings-manifest.js");
const template = fs.readFileSync(path.join(ROOT, "post-template.html"), "utf8");

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildPostJsonLd({ title, description, url, datePublishedIso, ogImage }) {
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
    author: { "@id": PERSON_ID },
    publisher: {
      "@type": "Person",
      "@id": PERSON_ID,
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

if (production) {
  fs.rmSync(OUTPUT, { recursive: true, force: true });
  fs.mkdirSync(OUTPUT, { recursive: true });

  // Only copy files needed by the deployed site, not the source tree.
  const publicPaths = [
    "index.html",
    "favicon.svg",
    "robots.txt",
    "owen-mcgrath-resume.pdf",
    "images",
    "styles",
    "scripts/script.js",
    "scripts/smooth-scroll.js",
    "scripts/narration.js",
    "scripts/writings-manifest.js",
    "content",
  ];
  const contentDir = path.join(ROOT, "content") + path.sep;
  // Responsive-image source masters (scripts/build-images.js
  // RESPONSIVE_IMAGES) are build inputs only: pages reference their
  // -300w/-600w/-900w derivatives, never the masters, so don't ship them
  // (~1.4 MB of headshots). Deliberately tied to that allowlist, NOT a
  // broad *.avif filter — content/ masters are referenced as <img src>
  // fallbacks and must keep shipping.
  const { RESPONSIVE_IMAGES } = require("./scripts/build-images.js");
  const responsiveMasters = new Set(
    RESPONSIVE_IMAGES.map((p) => path.resolve(ROOT, p)),
  );
  for (const publicPath of publicPaths) {
    fs.cpSync(path.join(ROOT, publicPath), path.join(OUTPUT, publicPath), {
      recursive: true,
      filter: (src) => {
        if (path.basename(src).startsWith(".")) return false;
        if (responsiveMasters.has(path.resolve(src))) return false;
        // Published HTML fragments are copied below for the preview overlay.
        const isFragment =
          src.startsWith(contentDir) && path.extname(src).toLowerCase() === ".html";
        return !isFragment;
      },
    });
  }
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
    let ogImageType = "image/jpeg";
    if (og) {
      ogImageUrl = og.url;
      ogImageAlt = escapeAttr(`Cover image for: ${post.title}`);
      ogImageType =
        OG_IMAGE_TYPES[path.extname(og.path).toLowerCase()] ?? "image/jpeg";
      console.log(`  og image: ${path.relative(ROOT, og.path)}`);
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
      .split("{{NARRATION_SRC}}")
      .join(`../../content/${folder}/${fileBase(post.file)}.narration.mp3`)
      .split("{{OG_IMAGE}}")
      .join(ogImageUrl)
      .split("{{OG_IMAGE_ALT}}")
      .join(ogImageAlt)
      .split("{{OG_IMAGE_TYPE}}")
      .join(ogImageType)
      .split("{{JSON_LD}}")
      .join(jsonLd)
      .split("{{BODY}}")
      .join(bodyHtml);

    const outDir = path.join(OUTPUT, "writings", folder);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, post.file), page);

    if (production) {
      const previewPath = path.join(OUTPUT, "content", folder, post.file);
      fs.mkdirSync(path.dirname(previewPath), { recursive: true });
      fs.copyFileSync(srcPath, previewPath);
    }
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

fs.writeFileSync(path.join(OUTPUT, "sitemap.xml"), buildSitemap(sitemapEntries));
console.log(`Wrote sitemap.xml (${sitemapEntries.length} entries)`);

console.log(`Done. ${built} page(s) built.`);
