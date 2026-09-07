const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const IMAGE_DIRS = [path.join(ROOT, "images"), path.join(ROOT, "content")];
const SOURCE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png"]);
const WIDTHS = [320, 640, 960, 1440];

function collectImages(dir) {
  if (!fs.existsSync(dir)) return [];
  const images = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) images.push(...collectImages(entryPath));
    else if (SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) images.push(entryPath);
  }
  return images;
}

async function processImage(source) {
  const image = sharp(source);
  const metadata = await image.metadata();
  const width = metadata.width || 0;
  const base = source.slice(0, source.lastIndexOf("."));
  const widths = WIDTHS.filter((target) => target < width);
  if (width > 0 && !widths.includes(width)) widths.push(width);

  for (const target of widths) {
    await image
      .clone()
      .resize({ width: target, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(`${base}-${target}.webp`);
    await image
      .clone()
      .resize({ width: target, withoutEnlargement: true })
      .avif({ quality: 55, effort: 4 })
      .toFile(`${base}-${target}.avif`);
  }
  console.log(`Processed ${path.relative(ROOT, source)} (${widths.join(", ")}px)`);
}

async function main() {
  const sources = IMAGE_DIRS.flatMap(collectImages);
  for (const source of sources) await processImage(source);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
