// Lighthouse CI budgets for the production build (see `lhci autorun` in
// .github/workflows/validate.yml). URLs are derived from the writings
// manifest so new posts are audited automatically. Reports are written
// to .lighthouseci/ and uploaded as a CI artifact — inspect a failing
// run there before tuning thresholds down.
const writingsManifest = require("./scripts/writings-manifest.js");

const postUrls = writingsManifest.flatMap((month) =>
  month.posts
    .filter((post) => !post.draft)
    .map((post) => `/writings/${month.folder}/${post.file}`)
);

module.exports = {
  ci: {
    collect: {
      staticDistDir: "./dist",
      url: ["/", ...postUrls],
      // Median of 3: single-run performance scores on shared CI runners
      // swing enough (home page measured 0.79–1.0 across environments)
      // to make a 1-run gate a coin flip.
      numberOfRuns: 3,
      settings: {
        // GitHub-hosted runners run Chrome in a container without sandbox support.
        chromeFlags: ["--no-sandbox"],
      },
    },
    assert: {
      assertions: {
        // A regression floor, not a target: pages score ~1.0 on a fast
        // local machine but materially lower on CI runners.
        "categories:performance": ["error", { minScore: 0.75 }],
        "categories:accessibility": ["error", { minScore: 0.9 }],
        "categories:best-practices": ["error", { minScore: 0.9 }],
        "categories:seo": ["error", { minScore: 0.9 }],
      },
    },
    upload: {
      target: "filesystem",
      // Without this, reports + manifest.json land in the repo root.
      outputDir: ".lighthouseci",
    },
  },
};
