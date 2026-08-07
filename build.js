#!/usr/bin/env node
// Generates static, fully-formed post pages at writings/<folder>/<file>
// from the raw content fragments in content/<folder>/<file>, using
// post-template.html and the metadata in scripts/writings-manifest.js.
//
// Run this after adding or editing any post, before deploying:
//   node build.js

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DOMAIN = "https://owencmcgrath.com";

const writingsManifest = require("./scripts/writings-manifest.js");
const template = fs.readFileSync(path.join(ROOT, "post-template.html"), "utf8");

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

let built = 0;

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
    const backHref = `../../index.html?openPost=${folder}:${post.file}`;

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
      .split("{{BODY}}")
      .join(bodyHtml);

    const outDir = path.join(ROOT, "writings", folder);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, post.file), page);
    built++;
    console.log(`Built writings/${folder}/${post.file}`);
  }
}

console.log(`Done. ${built} page(s) built.`);
