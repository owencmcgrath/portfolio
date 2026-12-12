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
      numberOfRuns: 1,
      settings: {
        // GitHub-hosted runners run Chrome in a container without sandbox support.
        chromeFlags: ["--no-sandbox"],
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["error", { minScore: 0.8 }],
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
