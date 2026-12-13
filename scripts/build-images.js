#!/usr/bin/env node
// Generates width-suffixed AVIF derivatives for images so <img srcset>
// can serve near-1:1 resolution instead of forcing large browser downscales
// (this is what caused the pixelated-in-Edge, fine-in-Safari difference —
// Chromium's downscaler is softer than WebKit's at large ratios).
//
// Convention: source `images/foo.ext` produces `images/foo-300w.avif`,
// `images/foo-600w.avif`, `images/foo-900w.avif` alongside it. The "w"
// suffix is deliberately distinct from ordinary content numbering like
// "headshot-light.avif" so real source files are never mistaken for
// already-built derivatives.
//
// Run before build.js (npm run build chains both):
//   node scripts/build-images.js

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const WIDTHS = [300, 600, 900];
const SOURCE_EXTS = new Set([".jpg", ".jpeg", ".png", ".avif", ".webp"]);

// Images referenced with <img srcset> outside of post content (e.g. the
// about-page headshots). Add a path here whenever a new standalone image
// gets a srcset in index.html or another template. This is a deliberate
// allowlist, not an auto-discovered directory: images/ also holds
// meta-tag-only assets (og-portfolio.jpg for og:image/twitter:image) that are
// referenced as one fixed URL each and must NOT
// get width derivatives generated for them.
const RESPONSIVE_IMAGES = [
  "images/headshot-light.avif",
  "images/headshot-dark.avif",
];

// content/ is auto-discovered: any image dropped alongside a post's HTML
// fragment is assumed to be inline post content that may want a srcset.
const AUTO_DISCOVER_DIRS = ["content"];

function isSourceCandidate(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (!SOURCE_EXTS.has(ext)) return false;
  const base = path.basename(filename, ext);
  if (/-\d+w$/.test(base)) return false; // already a derivative, e.g. foo-600w
  if (base.endsWith(".og")) return false; // OG cover image, handled by build.js
  return true;
}

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else if (isSourceCandidate(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

async function buildDerivatives(srcPath) {
  const dir = path.dirname(srcPath);
  const ext = path.extname(srcPath);
  const base = path.basename(srcPath, ext);
  const srcStat = fs.statSync(srcPath);

  const metadata = await sharp(srcPath).metadata();
  const srcWidth = metadata.width || 0;

  for (const width of WIDTHS) {
    if (srcWidth && width > srcWidth) continue; // don't upscale

    const outPath = path.join(dir, `${base}-${width}w.avif`);

    if (fs.existsSync(outPath)) {
      const outStat = fs.statSync(outPath);
      if (outStat.mtimeMs >= srcStat.mtimeMs) continue; // up to date
    }

    await sharp(srcPath)
      .resize({ width, withoutEnlargement: true })
      .avif({ quality: 62 })
      .toFile(outPath);

    console.log(`  wrote ${path.relative(ROOT, outPath)}`);
  }
}

async function main() {
  const allowlisted = RESPONSIVE_IMAGES.map((p) => path.join(ROOT, p)).filter(
    (p) => {
      if (!fs.existsSync(p)) {
        console.warn(
          `  warning: listed in RESPONSIVE_IMAGES but not found: ${path.relative(ROOT, p)}`,
        );
        return false;
      }
      return true;
    },
  );
  const discovered = AUTO_DISCOVER_DIRS.flatMap((d) =>
    walk(path.join(ROOT, d)),
  );
  const sourceFiles = [...allowlisted, ...discovered];

  if (sourceFiles.length === 0) {
    console.log(
      "No source images found (check RESPONSIVE_IMAGES and content/).",
    );
    return;
  }

  console.log(`Found ${sourceFiles.length} source image(s).`);
  for (const file of sourceFiles) {
    console.log(`Processing ${path.relative(ROOT, file)}`);
    try {
      await buildDerivatives(file);
    } catch (err) {
      console.warn(`  skipped (${err.message})`);
    }
  }
  console.log("Done building image derivatives.");
}

// Only run when executed directly (`node scripts/build-images.js`, as the
// build chain does). build.js require()s this file to read
// RESPONSIVE_IMAGES for its production-copy filter; running main() on
// require would regenerate derivatives as a side effect of every build.
if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { RESPONSIVE_IMAGES };
