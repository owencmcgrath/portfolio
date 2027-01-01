#!/usr/bin/env node
// Generates static post pages at writings/<folder>/<file> from raw content
// fragments in content/<folder>/<file>, using post-template.html and the
// metadata in scripts/writings-manifest.js. Also regenerates sitemap.xml.
//
// Run `node build.js` to generate pages in the source tree for local preview.
// Run `npm run build` to also generate responsive images and publish to dist/.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const production = process.argv.includes("--production");
const OUTPUT = production ? path.join(ROOT, "dist") : ROOT;
const SITE_CONFIG = require("./scripts/site-config.js");
const DOMAIN = SITE_CONFIG.domain;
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
const {
  escapeAttr,
  buildWritingListHtml,
  buildPostJsonLd,
  postDateToIso,
  fileBase,
  findOgImage,
  validateManifest,
  buildSitemap,
  buildLlmsTxt,
  buildLlmsFullTxt,
  extractAboutHtml,
} = require("./scripts/build-lib.js");

const manifestErrors = validateManifest(writingsManifest, ROOT);
// vercel.json CSP header must match the single-source CSP (#12): the
// header (which alone can enforce frame-ancestors) and the generated
// meta tags are built from the same constant and asserted equal here.
{
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const headers = (vercel.headers || []).flatMap((h) => h.headers || []);
  const cspHeader = headers.find((h) => h.key === "Content-Security-Policy")?.value;
  if (cspHeader !== SITE_CONFIG.csp) {
    console.error("vercel.json Content-Security-Policy header does not match scripts/site-config.js csp — sync them.");
    process.exit(1);
  }
}

if (manifestErrors.length > 0) {
  console.error(
    `Manifest/content validation failed (${manifestErrors.length} problem(s)):`,
  );
  for (const err of manifestErrors) console.error(`  - ${err}`);
  process.exit(1);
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
    "scripts/site-config.js",
    "scripts/writing-helpers.js",
    "scripts/home-data.js",
    "scripts/home-month-nav.js",
    "scripts/home-preview.js",
    "scripts/home-post-links.js",
    "scripts/home-month-list.js",
    "scripts/home-pill-nav.js",
    "scripts/home-boot.js",
    "scripts/smooth-scroll.js",
    "scripts/narration.js",
    "scripts/agent-copy.js",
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
        // content/*.md (résumé text for llms-full.txt) is a build input too.
        const ext = path.extname(src).toLowerCase();
        const isFragment = src.startsWith(contentDir) && (ext === ".html" || ext === ".md");
        return !isFragment;
      },
    });
  }

  // Render the writing list into dist/index.html at build time (#10) so
  // every post is linkable without JS. Production only: the in-tree
  // preview serves the source index.html, where script.js renders the
  // list and the token is just an (invisible) HTML comment.
  const indexPath = path.join(OUTPUT, "index.html");
  const indexHtml = fs.readFileSync(indexPath, "utf8");
  const token = "<!--BUILD:WRITING_LIST-->";
  if (!indexHtml.includes(token)) {
    console.error(`index.html is missing the ${token} token — cannot render writing list`);
    process.exit(1);
  }
  let renderedIndex = indexHtml.split(token).join(buildWritingListHtml(writingsManifest));
  const siteTokens = {
    "{{CSP}}": SITE_CONFIG.csp,
    "{{DOMAIN}}": SITE_CONFIG.domain,
    "{{BIO_DESCRIPTION}}": SITE_CONFIG.bioDescription,
    "{{SITE_TITLE}}": SITE_CONFIG.siteTitle,
    "{{JOB_TITLE}}": SITE_CONFIG.jobTitle,
  };
  for (const [tok, val] of Object.entries(siteTokens)) {
    renderedIndex = renderedIndex.split(tok).join(val);
  }
  if (/\{\{[A-Z_]+\}\}/.test(renderedIndex)) {
    console.error("dist/index.html still contains an unreplaced {{TOKEN}} after site-config substitution");
    process.exit(1);
  }
  fs.writeFileSync(indexPath, renderedIndex);
  // robots.txt sitemap URL from the same domain constant (#12).
  const robotsPath = path.join(OUTPUT, "robots.txt");
  fs.writeFileSync(
    robotsPath,
    fs.readFileSync(robotsPath, "utf8").split("{{DOMAIN}}").join(SITE_CONFIG.domain),
  );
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
      // Unreachable: validateManifest() above fails the build on a missing
      // fragment before any output is written. Kept as a hard error (not
      // warn-and-skip, which silently shipped a missing page) in case the
      // file disappears between validation and generation.
      console.error(`Missing fragment (validation should have caught): ${srcPath}`);
      process.exit(1);
    }

    const bodyHtml = fs.readFileSync(srcPath, "utf8").trim();
    const url = `${DOMAIN}/writings/${folder}/${post.file}`;
    const description = escapeAttr(post.excerpt || "A post by Owen McGrath.");
    const title = escapeAttr(post.title);
    const datePublishedIso = postDateToIso(post.date);
    const backHref = `../../index.html?openPost=${folder}:${post.file}`;

    const og = findOgImage(folder, post.file, ROOT, DOMAIN);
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
    }, PERSON_ID);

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
      .split("{{CSP}}")
      .join(SITE_CONFIG.csp)
      .split("{{ARTICLE_CREDIT}}")
      .join(SITE_CONFIG.articleCreditHtml)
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

fs.writeFileSync(path.join(OUTPUT, "sitemap.xml"), buildSitemap(sitemapEntries));
console.log(`Wrote sitemap.xml (${sitemapEntries.length} entries)`);

// /llms.txt (#50): plain-text index for AI agents, linked from both page
// types via <link rel="describedby"> and copied by the home page's
// "Copy for Agents" link. Generated like sitemap.xml (gitignored in-tree).
fs.writeFileSync(path.join(OUTPUT, "llms.txt"), buildLlmsTxt(writingsManifest, SITE_CONFIG));
console.log("Wrote llms.txt");

// /llms-full.txt (#50 follow-up): the whole site in one file (about,
// résumé text, every article in full) so an agent needs a single fetch.
// content/resume.md mirrors the PDF; its source-sha256 must match or the
// build fails, so the text can never silently drift from the PDF.
{
  const resumeMd = fs.readFileSync(path.join(ROOT, "content", "resume.md"), "utf8");
  const pdfHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(ROOT, "owen-mcgrath-resume.pdf")))
    .digest("hex");
  if (!extractAboutHtml(fs.readFileSync(path.join(ROOT, "index.html"), "utf8")).trim()) {
    console.error("index.html is missing the <!-- ABOUT:START --> … <!-- ABOUT:END --> block for llms-full.txt");
    process.exit(1);
  }
  const recorded = resumeMd.match(/source-sha256:\s*([0-9a-f]{64})/)?.[1];
  if (recorded !== pdfHash) {
    console.error(
      `content/resume.md is out of date with owen-mcgrath-resume.pdf (recorded ${recorded || "none"}, PDF ${pdfHash}). Update its text to match the PDF and set source-sha256 to the PDF's hash.`,
    );
    process.exit(1);
  }
  const full = buildLlmsFullTxt(writingsManifest, SITE_CONFIG, {
    readFragment: (folder, file) => fs.readFileSync(path.join(ROOT, "content", folder, file), "utf8"),
    resumeMarkdown: resumeMd,
    // About tab write-ups, from the source index.html markers.
    aboutHtml: extractAboutHtml(fs.readFileSync(path.join(ROOT, "index.html"), "utf8")),
  });
  fs.writeFileSync(path.join(OUTPUT, "llms-full.txt"), full);
  console.log(`Wrote llms-full.txt (${full.length} chars)`);
}

if (production) {
// Fingerprint + minify first-party CSS/JS (#16, production only):
// esbuild transform (no bundling — classic scripts stay classic and
// keep their load order), content-hash filenames, and rewrite every
// reference in the generated/copied HTML. Deterministic: same input
// bytes -> same hash -> same filename; changing one source changes
// only its own fingerprint + referring HTML. Source files are never
// modified; non-production preview keeps referencing the sources.
{
  const esbuild = require("esbuild");
  const replacements = [];
  for (const dir of ["styles", "scripts"]) {
    const absDir = path.join(OUTPUT, dir);
    for (const name of fs.readdirSync(absDir)) {
      if (!/\.(css|js)$/.test(name)) continue;
      const srcPath = path.join(absDir, name);
      const { code: minified } = esbuild.transformSync(
        fs.readFileSync(srcPath, "utf8"),
        { loader: name.endsWith(".css") ? "css" : "js", minify: true },
      );
      const hash = crypto.createHash("sha256").update(minified).digest("hex").slice(0, 8);
      const dot = name.lastIndexOf(".");
      const newName = `${name.slice(0, dot)}.${hash}${name.slice(dot)}`;
      fs.writeFileSync(path.join(absDir, newName), minified);
      fs.rmSync(srcPath);
      replacements.push([`${dir}/${name}`, `${dir}/${newName}`]);
      console.log(`  fingerprinted ${dir}/${name} -> ${newName}`);
    }
  }
  replacements.sort((a, b) => b[0].length - a[0].length);
  const htmlFiles = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (full.endsWith(".html")) htmlFiles.push(full);
    }
  })(OUTPUT);
  for (const file of htmlFiles) {
    const original = fs.readFileSync(file, "utf8");
    let html = original;
    for (const [oldRel, newRel] of replacements) {
      // Covers both relative (index.html) and root-absolute
      // (post-template) references; the relative pass already fixes
      // the tail of an absolute URL, the second pass is a no-op then.
      html = html.split(oldRel).join(newRel).split("/" + oldRel).join("/" + newRel);
    }
    if (html !== original) fs.writeFileSync(file, html);
  }
}
}

console.log(`Done. ${built} page(s) built.`);
