#!/usr/bin/env node
// Smoke-tests the production build in dist/ over HTTP.
//
// Why: build.js copies only `publicPaths` into dist/ and rewrites fragment
// and asset URLs as it goes, so a missing copy step or a stale reference
// 404s at runtime while `npm run build` still exits 0. This script serves
// dist/ on an ephemeral port and asserts that the home page, every
// published post page, its preview fragment, its narration MP3, its OG
// image, every local src/href/srcset reference, every in-page anchor, and
// the auto-generated sitemap.xml all resolve — and that the sitemap's
// <loc> set is exactly the home page plus every non-draft manifest post.
// Run after `npm run build`. `--external` additionally fetches off-site
// links (scheduled CI only; bot-blocking 403/429s are warnings, not failures).

const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
// Must match DOMAIN in build.js (the sitemap locs are built from it).
const DOMAIN = "https://www.owencmcgrath.com";
const OWN_HOSTS = new Set(["owencmcgrath.com", "www.owencmcgrath.com"]);
const checkExternal = process.argv.includes("--external");

const writingsManifest = require("./writings-manifest.js");
const publishedPosts = [];
for (const month of writingsManifest) {
  for (const post of month.posts) {
    if (!post.draft) publishedPosts.push({ folder: month.folder, file: post.file });
  }
}

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
};

function startServer() {
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let filePath = path.join(DIST, pathname);
    const relative = path.relative(DIST, filePath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      res.writeHead(403).end();
      return;
    }
    if (pathname.endsWith("/")) filePath = path.join(filePath, "index.html");
    else if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404).end("not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "Content-Length": stat.size,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` })
    );
  });
}

const failures = [];
const warnings = [];
let checkCount = 0;

function fail(message) {
  failures.push(message);
}
function warn(message) {
  warnings.push(message);
}

async function fetchText(base, urlPath) {
  const res = await fetch(base + urlPath);
  return { status: res.status, text: await res.text() };
}

async function headStatus(base, urlPath, cache) {
  if (!cache.has(urlPath)) {
    const res = await fetch(base + urlPath, { method: "HEAD" });
    cache.set(urlPath, res.status);
  }
  return cache.get(urlPath);
}

function decodeRef(raw) {
  return raw.replace(/&amp;/g, "&").trim();
}

// Returns { localPath, fragment } for references that resolve inside dist/,
// { external: url } for off-site references, or null to skip the reference.
function classifyRef(rawRef, pagePath) {
  const ref = decodeRef(rawRef);
  if (!ref || /^(mailto:|tel:|data:|javascript:)/i.test(ref)) return null;
  // Vercel injects its analytics/speed-insights scripts at the edge; these
  // paths exist only on Vercel's servers, never in dist/.
  if (ref.startsWith("/_vercel/")) return null;

  const hashIndex = ref.indexOf("#");
  const fragment = hashIndex >= 0 ? decodeRef(decodeURIComponent(ref.slice(hashIndex + 1))) : "";
  const beforeHash = hashIndex >= 0 ? ref.slice(0, hashIndex) : ref;

  if (/^(https?:)?\/\//i.test(beforeHash) || beforeHash.startsWith("//")) {
    let url;
    try {
      url = new URL(beforeHash.startsWith("//") ? `https:${beforeHash}` : beforeHash);
    } catch {
      return { external: ref };
    }
    if (!OWN_HOSTS.has(url.hostname) && url.origin !== DOMAIN) {
      return { external: url.href };
    }
    return { localPath: url.pathname, fragment };
  }

  const pathPart = beforeHash.split("?")[0];
  if (!pathPart) return { localPath: pagePath, fragment };
  const resolved = new URL(pathPart, `http://127.0.0.1${pagePath}`).pathname;
  return { localPath: resolved, fragment };
}

function extractRefs(html) {
  const refs = [];
  const attrRe = /\b(?:src|href|poster)\s*=\s*"([^"]*)"/gi;
  let match;
  while ((match = attrRe.exec(html)) !== null) refs.push(match[1]);
  const srcsetRe = /\bsrcset\s*=\s*"([^"]*)"/gi;
  while ((match = srcsetRe.exec(html)) !== null) {
    for (const candidate of match[1].split(",")) {
      const url = candidate.trim().split(/\s+/)[0];
      if (url) refs.push(url);
    }
  }
  return refs;
}

function extractIds(html) {
  const ids = new Set();
  const idRe = /\bid\s*=\s*"([^"]+)"/gi;
  let match;
  while ((match = idRe.exec(html)) !== null) ids.add(match[1]);
  return ids;
}

function extractOgImage(html) {
  const metaRe = /<meta\b[^>]*>/gi;
  let match;
  while ((match = metaRe.exec(html)) !== null) {
    const tag = match[0];
    if (/property\s*=\s*"og:image"/.test(tag)) {
      const content = tag.match(/\bcontent\s*=\s*"([^"]+)"/i);
      if (content) return content[1];
    }
  }
  return null;
}

// One external request. Node's fetch (undici) caps response headers at
// 16 KB; some big sites (finance.yahoo.com) send more, which surfaces as a
// bare "fetch failed" with cause UND_ERR_HEADERS_OVERFLOW even though the
// page loads fine in a browser. That case is a warning, not a dead link.
async function probeExternal(url) {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
      headers: { "user-agent": "Mozilla/5.0 (smoke-dist link check)" },
    });
    await res.body?.cancel();
    return { status: res.status };
  } catch (err) {
    return { error: err, code: err.cause?.code };
  }
}

async function checkExternalLinks(urls) {
  const unique = [...new Set(urls)];
  console.log(`Checking ${unique.length} external link(s)...`);
  for (let i = 0; i < unique.length; i += 5) {
    const batch = unique.slice(i, i + 5);
    await Promise.all(
      batch.map(async (url) => {
        checkCount++;
        let result = await probeExternal(url);
        // Scheduled CI runs from shared cloud IPs, where a connection is
        // sometimes dropped (awwwards.com failed two weekly runs this way
        // and loads fine otherwise). Retry a network error once before
        // calling the link dead.
        if (result.error && result.code !== "UND_ERR_HEADERS_OVERFLOW") {
          await new Promise((r) => setTimeout(r, 3000));
          result = await probeExternal(url);
        }
        if (result.error) {
          if (result.code === "UND_ERR_HEADERS_OVERFLOW") {
            warn(`external response headers too large for Node's fetch (reachable, not counted): ${url}`);
          } else {
            fail(`external link unreachable (${result.error.message}${result.code ? `, ${result.code}` : ""}): ${url}`);
          }
          return;
        }
        // 999 is LinkedIn's anti-bot response; the others are common bot walls.
        if ([401, 403, 405, 429, 999].includes(result.status)) {
          warn(`external ${result.status} (likely bot-blocked, not counted): ${url}`);
        } else if (result.status >= 400) {
          fail(`external link ${result.status}: ${url}`);
        }
      })
    );
  }
}

async function main() {
  if (!fs.existsSync(path.join(DIST, "index.html"))) {
    console.error("dist/index.html not found — run `npm run build` first.");
    process.exit(1);
  }
  const { server, base } = await startServer();
  const externalLinks = [];
  const headCache = new Map();
  const htmlCache = new Map();

  async function localHtmlText(urlPath) {
    if (!htmlCache.has(urlPath)) {
      const { status, text } = await fetchText(base, urlPath);
      htmlCache.set(urlPath, status === 200 ? text : null);
    }
    return htmlCache.get(urlPath);
  }

  try {
    // Sitemap: build.js auto-writes dist/sitemap.xml on every build; here we
    // verify the served file lists exactly home + published posts.
    checkCount++;
    const sitemapRes = await fetchText(base, "/sitemap.xml");
    if (sitemapRes.status !== 200) {
      fail(`GET /sitemap.xml -> ${sitemapRes.status}`);
    } else {
      if (!sitemapRes.text.includes("<urlset") || !sitemapRes.text.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"')) {
        fail("sitemap.xml is missing the urlset element/namespace");
      }
      const actual = [...sitemapRes.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
      const expected = [
        `${DOMAIN}/`,
        ...publishedPosts.map((p) => `${DOMAIN}/writings/${p.folder}/${p.file}`),
      ].sort();
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        fail(
          `sitemap.xml <loc> set mismatch.\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`
        );
      }
    }

    // llms.txt (#50): plain-text agent index must list every published
    // post by absolute URL and no drafts.
    checkCount++;
    const llmsRes = await fetchText(base, "/llms.txt");
    if (llmsRes.status !== 200) {
      fail(`GET /llms.txt -> ${llmsRes.status}`);
    } else {
      for (const p of publishedPosts) {
        const url = `${DOMAIN}/writings/${p.folder}/${p.file}`;
        if (!llmsRes.text.includes(`(${url})`)) fail(`llms.txt is missing ${url}`);
      }
      for (const month of writingsManifest) {
        for (const post of month.posts) {
          if (post.draft && llmsRes.text.includes(`/${month.folder}/${post.file}`)) {
            fail(`llms.txt lists draft ${month.folder}/${post.file}`);
          }
        }
      }
    }

    // llms-full.txt: one-fetch full text — every published post's title
    // and URL, the résumé section, and no drafts.
    checkCount++;
    const fullRes = await fetchText(base, "/llms-full.txt");
    if (fullRes.status !== 200) {
      fail(`GET /llms-full.txt -> ${fullRes.status}`);
    } else {
      if (!fullRes.text.includes("## Résumé")) fail("llms-full.txt is missing the Résumé section");
      for (const month of writingsManifest) {
        for (const post of month.posts) {
          const url = `${DOMAIN}/writings/${month.folder}/${post.file}`;
          const has = fullRes.text.includes(`### ${post.title}`) && fullRes.text.includes(url);
          if (!post.draft && !has) fail(`llms-full.txt is missing ${url}`);
          if (post.draft && fullRes.text.includes(url)) fail(`llms-full.txt lists draft ${url}`);
        }
      }
      if (/<(p|div|script|style|sup)\b/i.test(fullRes.text)) fail("llms-full.txt contains raw HTML tags");
    }

    const pagePaths = [
      "/",
      ...publishedPosts.map((p) => `/writings/${p.folder}/${p.file}`),
    ];

    for (const pagePath of pagePaths) {
      checkCount++;
      const html = await localHtmlText(pagePath === "/" ? "/index.html" : pagePath);
      if (html === null) {
        fail(`GET ${pagePath} -> non-200`);
        continue;
      }
      const ogImage = extractOgImage(html);
      if (ogImage) {
        checkCount++;
        const classified = classifyRef(ogImage, pagePath);
        if (classified?.localPath) {
          const status = await headStatus(base, classified.localPath, headCache);
          if (status !== 200) fail(`og:image for ${pagePath} -> ${status} (${classified.localPath})`);
        }
      }

      for (const rawRef of extractRefs(html)) {
        const classified = classifyRef(rawRef, pagePath);
        if (!classified) continue;
        checkCount++;
        if (classified.external) {
          if (checkExternal) externalLinks.push(classified.external);
          continue;
        }
        const status = await headStatus(base, classified.localPath, headCache);
        if (status !== 200) {
          fail(`${pagePath}: reference "${decodeRef(rawRef)}" -> ${status} (${classified.localPath})`);
          continue;
        }
        if (classified.fragment && classified.localPath.endsWith(".html")) {
          const targetHtml =
            classified.localPath === pagePath || (classified.localPath === "/index.html" && pagePath === "/")
              ? html
              : await localHtmlText(classified.localPath);
          if (targetHtml !== null && !extractIds(targetHtml).has(classified.fragment)) {
            fail(`${pagePath}: anchor "#${classified.fragment}" has no matching id in ${classified.localPath}`);
          }
        }
      }
    }

    for (const post of publishedPosts) {
      const baseName = post.file.replace(/\.[^.]+$/, "");
      for (const assetPath of [
        `/content/${post.folder}/${post.file}`,
        `/content/${post.folder}/${baseName}.narration.mp3`,
      ]) {
        checkCount++;
        const status = await headStatus(base, assetPath, headCache);
        if (status !== 200) fail(`post asset ${assetPath} -> ${status}`);
      }
    }

    if (checkExternal && externalLinks.length > 0) {
      await checkExternalLinks(externalLinks);
    }
  } finally {
    server.closeAllConnections?.();
    server.close();
  }

  for (const warning of warnings) console.warn(`WARN ${warning}`);
  if (failures.length > 0) {
    console.error(`\nSmoke test FAILED (${failures.length} failure(s) across ${checkCount} checks):`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(`Smoke test passed (${checkCount} checks).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
