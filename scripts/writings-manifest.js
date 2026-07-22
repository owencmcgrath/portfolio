// post fields:
//   file      (required) filename inside writings/<folder>/
//   title     (required)
//   date      (required) MM-DD-YYYY, used for sorting within a month
//   excerpt   (required) shown in the list view
//   draft     (optional) true = hidden from the site entirely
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
          "What the fastest growing grocery store in America can teach us about structuring LLMs.",
      },
    ],
  },
];
