// Unit tests for scripts/writing-helpers.js (#13). Run: npm test
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  monthLabelFromFolder,
  stripLeadingComment,
  sortEntries,
  flickVelocity,
} = require("../scripts/writing-helpers.js");
const { buildWritingListHtml } = require("../scripts/build-lib.js");

const titles = (entries) => entries.map((e) => e.title);

test("sortEntries: pinned first, then order when both present, then newest date", () => {
  const entries = [
    { title: "old", date: "01-01-2026" },
    { title: "new", date: "01-20-2026" },
    { title: "pinned-old", date: "01-02-2026", pinned: true },
    { title: "ord2", date: "01-15-2026", order: 2 },
    { title: "ord1", date: "01-03-2026", order: 1 },
  ];
  assert.deepEqual(titles(sortEntries(entries)), [
    "pinned-old",
    "ord1",
    "ord2",
    "new",
    "old",
  ]);
});

test("sortEntries: one-sided order wins over date; input not mutated", () => {
  const entries = [
    { title: "newer", date: "01-20-2026" },
    { title: "ordered-older", date: "01-01-2026", order: 1 },
  ];
  const out = sortEntries(entries);
  assert.deepEqual(titles(out), ["ordered-older", "newer"]);
  assert.equal(entries[0].title, "newer");
});

test("monthLabelFromFolder long and short", () => {
  assert.equal(monthLabelFromFolder("2026-12"), "December 2026");
  assert.equal(monthLabelFromFolder("2026-01", "short"), "Jan 2026");
});

test("stripLeadingComment strips one leading comment, otherwise trims", () => {
  assert.equal(stripLeadingComment("<!-- hi -->\n<p>x</p>"), "<p>x</p>");
  assert.equal(stripLeadingComment("<p>x</p>"), "<p>x</p>");
  assert.equal(stripLeadingComment("  <p>x</p>\n"), "<p>x</p>");
});

test("flickVelocity: empty samples and zero dt are 0; window bounds look-back", () => {
  assert.equal(flickVelocity([], 100, 1000), 0);
  const near = [
    { x: 0, t: 0 },
    { x: 50, t: 50 },
  ];
  assert.equal(flickVelocity(near, 100, 60), 100 / 60);
  const spread = [
    { x: 0, t: 0 },
    { x: 90, t: 950 },
  ];
  assert.equal(flickVelocity(spread, 100, 1000), 10 / 50);
  assert.equal(flickVelocity(spread, 100, 950), 0);
});

// Parity pin (#10/#13): build-time list order must equal the runtime
// loadWritings order (draft filter -> sortEntries -> months newest-first).
test("sort parity: buildWritingListHtml order equals sortEntries-based runtime order", () => {
  const manifest = [
    {
      folder: "2026-02",
      posts: [
        { file: "b.html", title: "B", date: "02-02-2026", excerpt: "b" },
        { file: "a.html", title: "A", date: "02-10-2026", excerpt: "a", order: 2 },
        { file: "c.html", title: "C", date: "02-03-2026", excerpt: "c", order: 1 },
        { file: "d.html", title: "D", date: "02-04-2026", excerpt: "d", draft: true },
      ],
    },
    { folder: "2026-01", posts: [{ file: "jan.html", title: "Jan", date: "01-01-2026", excerpt: "j" }] },
  ];
  const runtimeOrder = manifest
    .map(({ folder, posts }) => ({
      folder,
      entries: sortEntries(
        posts
          .filter((p) => !p.draft)
          .map((p) => ({ ...p, folder, filename: p.file })),
      ),
    }))
    .filter((m) => m.entries.length > 0)
    .sort((a, b) => b.folder.localeCompare(a.folder))
    .flatMap((m) => m.entries.map((e) => `writings/${e.folder}/${e.filename}`));

  const buildOrder = [
    ...buildWritingListHtml(manifest).matchAll(/href="([^"]+)"/g),
  ].map((m) => m[1]);

  assert.deepEqual(buildOrder, runtimeOrder);
});
