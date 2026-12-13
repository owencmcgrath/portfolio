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
