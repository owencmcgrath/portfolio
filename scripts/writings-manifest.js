// post fields:
//   file      (required) filename inside content/<folder>/ (and, once built,
//             writings/<folder>/)
//   title     (required)
//   date      (required) MM-DD-YYYY, used for sorting within a month
//   excerpt   (required) shown in the list view and used as the meta
//             description on the generated post page
//   draft     (optional) true = hidden from the site entirely, skipped by
//             build.js
//   order     (optional) lower numbers sort first within their month,
//             overriding the default newest-first date sort. Omit to just
//             sort by date.
//   pinned    (optional) true = always sorts before non-pinned posts in
//             its month, regardless of date/order

const writingsManifest = [
  {
    folder: "2026-12",
    posts: [
      {
        file: "what-i-read-in-2026.html",
        title: "What I Read in 2026",
        date: "12-06-2026",
        excerpt:
          "Seven and a half books in 2026, from behavioral economics to financial crises, and what I plan to read next.",
      },
    ],
  },
  {
    folder: "2026-07",
    posts: [
      {
        file: "llms-as-grocery-stores.html",
        title: "LLMs as Grocery Stores",
        date: "07-20-2026",
        excerpt:
          "ALDI's tiny-store focus made it America's fastest growing grocer. What focus-on-less teaches us about structuring LLMs and the future of smaller models.",
      },
    ],
  },
  {
    folder: "2026-09",
    posts: [
      {
        file: "doing-hard-things-is-simple-unfortunately.html",
        title: "Doing Hard Things is Simple, Unfortunately",
        date: "09-07-2026",
        excerpt:
          "Excessive planning isn't a symptom of a good project, it's a sign of avoiding real work.",
      },
    ],
  },
];

// Allow build.js (Node/CommonJS) to require() this same file that the
// browser loads as a plain script. `module` is undefined in the browser,
// so this line is a no-op there.
if (typeof module !== "undefined" && module.exports) {
  module.exports = writingsManifest;
}
