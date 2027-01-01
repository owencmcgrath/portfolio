// Unit tests for scripts/build-lib.js (#13) — pure build helpers, no DOM,
// no network. Run: npm test (node --test tests/).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  escapeAttr,
  escapeText,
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
} = require("../scripts/build-lib.js");
const { sortEntries } = require("../scripts/writing-helpers.js");

test("escapeAttr escapes &, \", <, >", () => {
  assert.equal(escapeAttr('a & "b" <c>'), "a &amp; &quot;b&quot; &lt;c&gt;");
});

test("escapeText escapes &, <, > but leaves quotes", () => {
  assert.equal(escapeText('a & "b" <c>'), 'a &amp; "b" &lt;c&gt;');
});

test("postDateToIso converts MM-DD-YYYY", () => {
  assert.equal(postDateToIso("12-06-2026"), "2026-12-06");
  assert.equal(postDateToIso("1-2-2026"), "2026-01-02");
});

test("fileBase strips the last extension", () => {
  assert.equal(fileBase("what-i-read-in-2026.html"), "what-i-read-in-2026");
  assert.equal(fileBase("archive.tar.gz"), "archive.tar");
});

test("buildPostJsonLd: </script> guard + quote/backslash round-trip", () => {
  const title = 'A "quoted" \\ title </script><script>alert(1)</script>';
  const json = buildPostJsonLd(
    {
      title,
      description: "desc </script>",
      url: "https://example.com/writings/2026-01/x.html",
      datePublishedIso: "2026-01-02",
      ogImage: "https://example.com/og.jpg",
    },
    "https://example.com/#person",
  );
  assert.ok(!json.includes("</script>"), "no raw </script> may survive");
  const parsed = JSON.parse(json);
  assert.equal(parsed.headline, title);
  assert.equal(parsed.description, "desc </script>");
  assert.equal(parsed.author["@id"], "https://example.com/#person");
});

test("buildSitemap lists entries, omits lastmod when null", () => {
  const xml = buildSitemap([
    { loc: "https://example.com/", changefreq: "monthly", priority: "1.0", lastmod: null },
    { loc: "https://example.com/writings/2026-01/x.html", changefreq: "monthly", priority: "0.8", lastmod: "2026-01-02" },
  ]);
  assert.match(xml, /<loc>https:\/\/example\.com\/<\/loc>/);
  assert.match(xml, /<lastmod>2026-01-02<\/lastmod>/);
  assert.equal((xml.match(/<lastmod>/g) || []).length, 1);
});

test("buildWritingListHtml: sort parity with sortEntries, drafts/empty months excluded", () => {
  const posts = [
    { file: "b.html", title: "B <i>old</i>", date: "01-10-2026", excerpt: "b & c" },
    { file: "a.html", title: "A", date: "01-20-2026", excerpt: "a" },
    { file: "pin.html", title: "Pinned", date: "01-01-2026", excerpt: "p", pinned: true },
    { file: "ord2.html", title: "Ord2", date: "01-15-2026", excerpt: "o2", order: 2 },
    { file: "ord1.html", title: "Ord1", date: "01-05-2026", excerpt: "o1", order: 1 },
    { file: "draft.html", title: "Draft", date: "01-31-2026", excerpt: "d", draft: true },
  ];
  const manifest = [
    { folder: "2026-01", posts },
    { folder: "2025-12", posts: [{ file: "only-draft.html", title: "X", date: "12-01-2025", excerpt: "x", draft: true }] },
    { folder: "2026-02", posts: [{ file: "feb.html", title: "Feb", date: "02-01-2026", excerpt: "f" }] },
  ];
  const html = buildWritingListHtml(manifest);
  const hrefs = [...html.matchAll(/href="(writings\/[^"]+)"/g)].map((m) => m[1]);
  // Expected order computed through the browser helper (pinned > order > date).
  const expectedEntries = sortEntries(posts.filter((p) => !p.draft)).map(
    (p) => `writings/2026-01/${p.file}`,
  );
  assert.deepEqual(hrefs, ["writings/2026-02/feb.html", ...expectedEntries]);
  assert.ok(!html.includes("draft.html"));
  assert.ok(!html.includes("only-draft.html"));
  assert.match(html, /B &lt;i&gt;old&lt;\/i&gt;/);
  assert.match(html, /<h2>February 2026<\/h2>/);
});

test("findOgImage: generated .og.jpg wins; hand-made-only falls back .png/.jpeg/.webp (#15)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ogtest-"));
  const dir = path.join(root, "content", "2026-01");
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, "pic.og");
  const url = () => findOgImage("2026-01", "pic.html", root, "https://example.com")?.url;
  assert.equal(url(), undefined);
  fs.writeFileSync(base + ".webp", "x");
  assert.equal(url(), "https://example.com/content/2026-01/pic.og.webp");
  fs.writeFileSync(base + ".png", "x");
  assert.equal(url(), "https://example.com/content/2026-01/pic.og.png");
  // Generated card beats every hand-made asset (#15 shadow rule).
  fs.writeFileSync(base + ".jpg", "x");
  assert.equal(url(), "https://example.com/content/2026-01/pic.og.jpg");
  fs.rmSync(base + ".jpg");
  assert.equal(url(), "https://example.com/content/2026-01/pic.og.png");
});

function tmpRootWithFragment(fragment, extraFiles = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "valtest-"));
  const dir = path.join(root, "content", "2026-01");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "a.html"), fragment);
  for (const [name, content] of Object.entries(extraFiles)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return root;
}

const manifestOf = (posts) => [{ folder: "2026-01", posts }];
const goodPost = { file: "a.html", title: "T", date: "01-02-2026", excerpt: "ex" };

test("validateManifest accepts a valid tree", () => {
  const root = tmpRootWithFragment("<p>hi</p>");
  assert.deepEqual(validateManifest(manifestOf([goodPost]), root), []);
});

test("validateManifest aggregates: missing fragment, bad date, folder mismatch, duplicate, <h1>", () => {
  const root = tmpRootWithFragment("<h1>nope</h1>");
  const errors = validateManifest(
    manifestOf([
      goodPost,
      { ...goodPost },
      { file: "gone.html", title: "G", date: "01-03-2026", excerpt: "g" },
      { file: "a.html", title: "Bad", date: "13-40-2026", excerpt: "b" },
      { file: "a.html", title: "Mismatch", date: "03-01-2026", excerpt: "m" },
    ]),
    root,
  );
  const text = errors.join("\n");
  assert.match(text, /fragment contains <html>\/<head>\/<body>\/<h1>/);
  assert.match(text, /gone\.html: fragment not found/);
  assert.match(text, /not a real calendar date/);
  assert.match(text, /does not fall in folder "2026-01"/);
  assert.match(text, /duplicate manifest entry/);
});

test("validateManifest flags missing fields and validates drafts too", () => {
  const root = tmpRootWithFragment("<p>x</p>");
  const errors = validateManifest(
    manifestOf([{ file: "a.html", date: "01-02-2026", draft: true }]),
    root,
  );
  assert.match(errors.join("\n"), /missing or empty required field "title"/);
  assert.match(errors.join("\n"), /missing or empty required field "excerpt"/);
});

test("validateManifest flags missing img file and empty alt", () => {
  const root = tmpRootWithFragment('<p>x</p><img src="nope.png" alt="">');
  const errors = validateManifest(manifestOf([goodPost]), root);
  const text = errors.join("\n");
  assert.match(text, /missing non-empty alt/);
  assert.match(text, /nope\.png"> not found beside fragment/);
});

test("buildLlmsTxt lists non-draft posts newest-first with absolute URLs", () => {
  const manifest = [
    { folder: "2026-07", posts: [{ file: "a.html", title: "Old", date: "07-01-2026", excerpt: "old one" }] },
    {
      folder: "2026-12",
      posts: [
        { file: "b.html", title: "New", date: "12-05-2026", excerpt: "new\none" },
        { file: "d.html", title: "Draft", date: "12-09-2026", excerpt: "x", draft: true },
      ],
    },
  ];
  const txt = buildLlmsTxt(manifest, {
    domain: "https://example.com",
    jobTitle: "TPM",
    bioDescription: "Bio.",
  });
  assert.match(txt, /^# Owen McGrath\n/);
  assert.ok(txt.includes("https://example.com/owen-mcgrath-resume.pdf"));
  assert.ok(!txt.includes("Draft"));
  const newIdx = txt.indexOf("- [New](https://example.com/writings/2026-12/b.html) (2026-12-05): new one");
  const oldIdx = txt.indexOf("- [Old](https://example.com/writings/2026-07/a.html) (2026-07-01): old one");
  assert.ok(newIdx > 0 && oldIdx > newIdx);
});

test("fragmentToMarkdown converts fragment markup and drops scripts/styles", () => {
  const html = `<!-- note -->
<p>Hello <em>there</em> &amp; <a href="https://x.com" target="_blank">X
  site</a><sup><a href="#fn1" id="fnref1">1</a></sup>.</p>
<h2 class="book-heading">1. A Book</h2>
<div class="book-isbn"><span><code>9780374275631</code></span><button>copy</button></div>
<ul><li>one</li><li>two</li></ul>
<style>.a{}</style><script>alert(1)</script>
<ol class="footnotes"><li id="fn1"><a href="https://src.com">Source — title</a>
<a href="#fnref1" aria-label="Back"></a></li></ol>`;
  const md = fragmentToMarkdown(html);
  assert.ok(md.startsWith("Hello *there* & [X site](https://x.com)[^1]."));
  assert.ok(md.includes("## 1. A Book"));
  assert.ok(md.includes("ISBN: 9780374275631"));
  assert.ok(md.includes("- one\n- two"));
  assert.ok(md.includes("## Notes\n\n[^1]: [Source — title](https://src.com)"));
  assert.ok(!/alert|\.a\{|note|<|copy/.test(md));
});

test("buildLlmsFullTxt includes résumé text and every non-draft post in full", () => {
  const manifest = [
    {
      folder: "2026-12",
      posts: [
        { file: "b.html", title: "New", date: "12-05-2026", excerpt: "ex" },
        { file: "d.html", title: "Draft", date: "12-09-2026", excerpt: "x", draft: true },
      ],
    },
  ];
  const txt = buildLlmsFullTxt(
    manifest,
    { domain: "https://example.com", jobTitle: "TPM", bioDescription: "Bio." },
    {
      readFragment: (folder, file) => `<p>Body of ${folder}/${file}</p><h2>Part</h2>`,
      resumeMarkdown: "<!-- source-sha256: x -->\n# Résumé: Owen\n\n## Education\n\nCreighton",
    },
  );
  assert.ok(txt.includes("## Résumé\n\n### Education\n\nCreighton"));
  assert.ok(txt.includes("### New\n\nPublished 2026-12-05 · https://example.com/writings/2026-12/b.html"));
  assert.ok(txt.includes("Body of 2026-12/b.html"));
  assert.ok(txt.includes("#### Part"));
  assert.ok(!txt.includes("Draft") && !txt.includes("source-sha256"));
});

test("extractAboutHtml pulls the marked About block", () => {
  const html = "<div><!-- ABOUT:START note --><h2>Experience</h2><p>x</p><!-- ABOUT:END --></div>";
  assert.equal(extractAboutHtml(html).trim(), "<h2>Experience</h2><p>x</p>");
  assert.equal(extractAboutHtml("<p>none</p>"), "");
});
