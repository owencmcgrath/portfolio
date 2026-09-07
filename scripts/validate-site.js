const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DOMAIN = "https://owencmcgrath.com";
const manifest = require(path.join(ROOT, "scripts", "writings-manifest.js"));
const errors = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function validDate(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value || "");
  if (!match) return false;
  const [, month, day, year] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  return date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day);
}

function resolveLocalReference(file, reference) {
  const withoutHash = reference.split("#")[0].split("?")[0];
  if (!withoutHash || withoutHash.startsWith("mailto:") || withoutHash.startsWith("tel:")) return null;
  if (withoutHash.startsWith("/_vercel/")) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(withoutHash) && !withoutHash.startsWith(DOMAIN)) return null;
  const sitePath = withoutHash.startsWith(DOMAIN)
    ? new URL(withoutHash).pathname
    : withoutHash;
  const resolved = sitePath.startsWith("/")
    ? path.join(ROOT, sitePath.slice(1))
    : path.resolve(path.dirname(file), sitePath);
  return { resolved, reference };
}

function htmlFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(file);
    return file.endsWith(".html") ? [file] : [];
  });
}

const seen = new Set();
for (const month of manifest) {
  check(/^\d{4}-\d{2}$/.test(month.folder), `Invalid month folder: ${month.folder}`);
  for (const post of month.posts) {
    const key = `${month.folder}/${post.file}`;
    check(!seen.has(key), `Duplicate article: ${key}`);
    seen.add(key);
    check(/^[a-z0-9][a-z0-9-]*\.html$/.test(post.file), `Invalid article filename: ${key}`);
    check(validDate(post.date), `Invalid article date: ${key} (${post.date})`);
    if (!post.draft) {
      check(
        fs.existsSync(path.join(ROOT, "content", month.folder, post.file)),
        `Missing article content: content/${key}`,
      );
    }
  }
}

const files = [path.join(ROOT, "index.html"), ...htmlFiles(path.join(ROOT, "writings"))];
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  const references = [...source.matchAll(/(?:href|src)=["']([^"']+)["']/g)].map((match) => match[1]);
  for (const reference of references) {
    const local = resolveLocalReference(file, reference);
    if (!local) continue;
    check(fs.existsSync(local.resolved), `Broken local link: ${path.relative(ROOT, file)} -> ${reference}`);
  }
}

const sitemap = path.join(ROOT, "sitemap.xml");
check(fs.existsSync(sitemap), "Missing sitemap.xml");
if (fs.existsSync(sitemap)) {
  const sitemapSource = fs.readFileSync(sitemap, "utf8");
  for (const url of sitemapSource.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const parsed = new URL(url[1]);
    const local = path.join(ROOT, parsed.pathname === "/" ? "index.html" : parsed.pathname.slice(1));
    check(fs.existsSync(local), `Sitemap points to missing file: ${url[1]}`);
  }
}

if (errors.length) {
  console.error(errors.map((error) => `- ${error}`).join("\n"));
  process.exit(1);
}

console.log(`Validated ${files.length} HTML file(s), ${seen.size} article(s), and sitemap.xml`);
