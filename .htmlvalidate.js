// HTML validation for the generated pages (dist/index.html +
// dist/writings/**). Content fragments under dist/content/ are NOT
// validated here: they are not standalone documents (no doctype/head),
// and they get validated indirectly once build.js inlines them into
// the generated post pages.
module.exports = {
  extends: ["html-validate:recommended"],
  rules: {
    // Both templates use lowercase `<!doctype html>` and self-closing
    // void elements (`<meta ... />`, `<img ... />`) throughout. Both are
    // valid HTML5; these are house-style choices, not validity issues.
    // (`<style>` in a fragment body is the one deliberate exception to
    // element-permitted-content — see the targeted disable comment in
    // content/2026-12/what-i-read-in-2026.html.)
    "doctype-style": "off",
    "void-style": ["error", { style: "selfclose" }],
  },
};
