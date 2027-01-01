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
      "tests/**/*.js",
    ],
    ...commonJs,
  },
  {
    // writings-manifest.js runs in the browser AND is require()d by
    // Node (its CommonJS shim is behind a typeof guard), so it needs
    // both global sets.
    files: ["scripts/writings-manifest.js", "scripts/writing-helpers.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, ...globals.node },
    },
    rules: { ...js.configs.recommended.rules },
  },
  {
    files: ["scripts/home-data.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",

      },
    },
    rules: { ...browserScript.rules, "no-unused-vars": ["error", { varsIgnorePattern: "^(ARTICLE_CREDIT_HTML|aboutNav|aboutView|homeView|desktopPreview|fetchPostBody|loadWritings|monthNav|monthNavList|months|nav|openLinksInNewTab|pillBg|previewCard|previewDock|previewGreen|previewNarration|previewOverlay|previewPath|previewRed|previewYellow|writingContent|writingView)$" }] },
  },
  {
    files: ["scripts/home-month-nav.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
        aboutNav: "writable",
        aboutView: "writable",
        monthNav: "writable",
        monthNavList: "writable",
        months: "writable",
        nav: "writable",
        transitionToMonth: "writable",
        transitioning: "writable",
      },
    },
    rules: { ...browserScript.rules, "no-unused-vars": ["error", { varsIgnorePattern: "^(buildMonthNav|buildAboutIndexes|monthIndex|switchAboutGroup|updateMonthNavActive)$" }] },
  },
  {
    files: ["scripts/home-preview.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
        ARTICLE_CREDIT_HTML: "writable",
        desktopPreview: "writable",
        endDrag: "writable",
        fetchPostBody: "writable",
        monthNav: "writable",
        months: "writable",
        nav: "writable",
        openLinksInNewTab: "writable",
        previewCard: "writable",
        previewDock: "writable",
        previewGreen: "writable",
        previewNarration: "writable",
        previewOverlay: "writable",
        previewPath: "writable",
        previewRed: "writable",
        previewYellow: "writable",
      },
    },
    rules: { ...browserScript.rules, "no-unused-vars": ["error", { varsIgnorePattern: "^(openPreview|previewOpen|restorePreviewTabs)$" }] },
  },
  {
    files: ["scripts/home-post-links.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
        fetchPostBody: "writable",
        monthIndex: "writable",
        months: "writable",
        openPreview: "writable",
        writingContent: "writable",
      },
    },
    rules: { ...browserScript.rules },
  },
  {
    files: ["scripts/home-month-list.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
        aboutNav: "writable",
        aboutView: "writable",
        buildMonthNav: "writable",
        monthIndex: "writable",
        monthNav: "writable",
        monthNavList: "writable",
        months: "writable",
        nav: "writable",
        previewDock: "writable",
        previewOpen: "writable",
        switchAboutGroup: "writable",
        switchPill: "writable",
        updateMonthNavActive: "writable",
        writingContent: "writable",
        writingView: "writable",
      },
    },
    rules: { ...browserScript.rules, "no-unused-vars": ["error", { varsIgnorePattern: "^(renderMonth|resetMonthTransition|touchStartX|touchStartY|transitionToMonth|transitioning)$" }] },
  },
  {
    files: ["scripts/home-pill-nav.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
        aboutNav: "writable",
        aboutView: "writable",
        homeView: "writable",
        monthNav: "writable",
        months: "writable",
        nav: "writable",
        pillBg: "writable",
        previewOpen: "writable",
        renderMonth: "writable",
        resetAboutPaging: "writable",
        resetMonthTransition: "writable",
        touchStartX: "writable",
        touchStartY: "writable",
        transitioning: "writable",
        writingContent: "writable",
        writingView: "writable",
      },
    },
    rules: { ...browserScript.rules, "no-unused-vars": ["error", { varsIgnorePattern: "^(endDrag|placePill|switchPill|syncPillTabs)$" }] },
  },
  {
    files: ["scripts/home-boot.js"],
    // Cross-file lexical globals (#14): top-level bindings declared in
    // the other home-*.js classic scripts, loaded in banner order.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        writingsManifest: "readonly",
        monthLabelFromFolder: "readonly",
        stripLeadingComment: "readonly",
        sortEntries: "readonly",
        flickVelocity: "readonly",
        SITE_CONFIG: "readonly",
        Lenis: "readonly",
        resetNarrationUI: "readonly",
        pauseNarration: "readonly",
        restoreNarration: "readonly",
        aboutView: "writable",
        buildAboutIndexes: "writable",
        homeView: "writable",
        loadWritings: "writable",
        monthIndex: "writable",
        monthNav: "writable",
        months: "writable",
        nav: "writable",
        openPreview: "writable",
        placePill: "writable",
        renderMonth: "writable",
        restorePreviewTabs: "writable",
        syncPillTabs: "writable",
        writingView: "writable",
      },
    },
    rules: { ...browserScript.rules },
  },
  {
    files: ["scripts/smooth-scroll.js"],
    // Lenis is a CDN script-tag global.
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        Lenis: "readonly",
        SITE_CONFIG: "readonly",
      },
    },
    rules: { ...browserScript.rules },
  },
  {
    files: ["scripts/narration.js"],
    ...browserScript,
  },
  {
    // SITE_CONFIG is read behind a typeof guard (site-config.js loads first).
    files: ["scripts/agent-copy.js"],
    languageOptions: {
      ...browserScript.languageOptions,
      globals: {
        ...browserScript.languageOptions.globals,
        SITE_CONFIG: "readonly",
      },
    },
    rules: { ...browserScript.rules },
  },
];
