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
];

// Allow build.js (Node/CommonJS) to require() this same file that the
// browser loads as a plain script. `module` is undefined in the browser,
// so this line is a no-op there.
if (typeof module !== "undefined" && module.exports) {
  module.exports = writingsManifest;
}
