#!/usr/bin/env node
// Scaffolds a new article: creates content/<YYYY-MM>/<slug>.html and appends
// a manifest entry to scripts/writings-manifest.js.
//
// Usage:
//   node scripts/new-article.js --title "My Article" --date 2026-09-07 \
//     --excerpt "Short summary."
//
// Date accepts YYYY-MM-DD or MM-DD-YYYY.

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const MANIFEST = path.join(ROOT, "scripts", "writings-manifest.js");

function die(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key.startsWith("--")) die(`unexpected argument "${key}"`);
    args[key.slice(2)] = argv[i + 1];
  }
  return args;
}

function slugify(title) {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Returns { iso: "YYYY-MM-DD", mdy: "MM-DD-YYYY", folder: "YYYY-MM" }
function parseDate(input) {
  let m = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const [, y, mo, d] = m;
    if (+mo < 1 || +mo > 12) die(`invalid month in "${input}"`);
    if (+d < 1 || +d > 31) die(`invalid day in "${input}"`);
    return {
      iso: input,
      mdy: `${mo}-${d}-${y}`,
      folder: `${y}-${mo}`,
    };
  }
  m = input.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (m) {
    const [, mo, d, y] = m;
    if (+mo < 1 || +mo > 12) die(`invalid month in "${input}"`);
    if (+d < 1 || +d > 31) die(`invalid day in "${input}"`);
    return {
      iso: `${y}-${mo}-${d}`,
      mdy: input,
      folder: `${y}-${mo}`,
    };
  }
  die(`unrecognized date "${input}" (use YYYY-MM-DD or MM-DD-YYYY)`);
}

const args = parseArgs(process.argv.slice(2));
const title = args.title;
const excerpt = args.excerpt;
if (!title || !excerpt) die("required: --title, --date, --excerpt");
if (!args.date) die("required: --date");
const { folder, mdy } = parseDate(args.date);

const slug = slugify(title);
if (!slug) die(`title "${title}" produces an empty slug`);
const file = `${slug}.html`;

const contentDir = path.join(ROOT, "content", folder);
const contentFile = path.join(contentDir, file);
if (fs.existsSync(contentFile)) die(`${contentFile} already exists`);

// Duplicate manifest entry check
delete require.cache[require.resolve(MANIFEST)];
const manifest = require(MANIFEST);
const dup = manifest.some((month) =>
  month.posts.some((post) => post.folder === folder && post.file === file)
);
if (dup) die(`manifest already has ${folder}/${file}`);

const entry = `      {
        file: "${file}",
        title: "${title.replace(/"/g, '\\"')}",
        date: "${mdy}",
        excerpt:
          "${excerpt.replace(/"/g, '\\"')}",
      },
`;

const bodyTemplate = `<!--
  Draft scaffold for "${title}". Write the article body here as HTML
  fragments: <p>, <h2>, <ul>, <ol>, <em>, <a>, etc. No <html>/<head>/
  <body> wrappers — post-template.html provides the page shell.
-->
<p>
    Opening paragraph...
</p>
`;

let manifestSrc = fs.readFileSync(MANIFEST, "utf8");
const monthRegex = new RegExp(
  `(folder: "${folder}",[\\s\\S]*?posts: \\[\\n)`
);
if (monthRegex.test(manifestSrc)) {
  manifestSrc = manifestSrc.replace(monthRegex, `$1${entry}`);
} else {
  const monthBlock = `  {
    folder: "${folder}",
    posts: [
${entry}    ],
  },
`;
  manifestSrc = manifestSrc.replace(/\n\];\s*$/, `\n${monthBlock}];\n`);
}

fs.mkdirSync(contentDir, { recursive: true });
fs.writeFileSync(contentFile, bodyTemplate);
fs.writeFileSync(MANIFEST, manifestSrc);

console.log(`Created content/${folder}/${file}`);
console.log(`Added manifest entry for ${folder}/${file}`);
console.log("Next steps:");
console.log("  1. Write the article in content/" + folder + "/" + file);
console.log("  2. node build.js");
