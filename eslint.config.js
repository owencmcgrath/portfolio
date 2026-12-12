// ESLint flat config. This repo has two JS worlds: classic browser
// scripts (no modules, loaded as-is) and CommonJS build/CI scripts.
// Lint both with the recommended correctness rules; formatting is
// governed by .editorconfig, not ESLint, so no stylistic rules here.
const js = require("@eslint/js");
const globals = require("globals");

const commonJs = {
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "commonjs",
    globals: { ...globals.node },
  },
  rules: { ...js.configs.recommended.rules },
};

const browserScript = {
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "script",
    globals: { ...globals.browser },
  },
  rules: { ...js.configs.recommended.rules },
};

module.exports = [
  {
    ignores: [
      "dist/**",
      "writings/**",
      "node_modules/**",
      ".lighthouseci/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  {
    files: [
      "build.js",
      "scripts/build-*.js",
      "scripts/smoke-dist.js",
      "eslint.config.js",
      "playwright.config.js",
      ".htmlvalidate.js",
      ".lighthouserc.cjs",
      "e2e/**/*.js",
    ],
    ...commonJs,
  },
  {
    // writings-manifest.js runs in the browser AND is require()d by
    // Node (its CommonJS shim is behind a typeof guard), so it needs
    // both global sets.
    files: ["scripts/writings-manifest.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, ...globals.node },
    },
    rules: { ...js.configs.recommended.rules },
  },
  {
    files: ["scripts/script.js"],
    // Cross-script and CDN globals: writings-manifest.js declares
    // writingsManifest as a top-level const in an earlier classic
    // script; Lenis comes from the jsDelivr CDN script tag;
    // resetNarrationUI/pauseNarration/restoreNarration are exposed
    // on window by narration.js.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
      },
    },
    rules: { ...browserScript.rules },
  },
  {
    files: ["scripts/smooth-scroll.js"],
    // gsap / ScrollTrigger / Lenis are CDN script-tag globals.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        gsap: "readonly",
        ScrollTrigger: "readonly",
        Lenis: "readonly",
      },
    },
    rules: { ...browserScript.rules },
  },
  {
    files: ["scripts/narration.js"],
    ...browserScript,
  },
];
