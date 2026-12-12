// Stylelint correctness rules only. Formatting (4-space indent per
// .editorconfig, quote style, hex casing) is house style owned by
// humans, not a CI gate — stylelint-config-standard would demand a
// repo-wide reformat for zero bug-finding benefit. These rules catch
// actual mistakes: unknown properties, invalid hex, broken calc(),
// duplicate properties/selectors, unknown pseudo-classes.
module.exports = {
  rules: {
    "color-no-invalid-hex": true,
    "declaration-block-no-duplicate-properties": true,
    "font-family-no-duplicate-names": true,
    "font-family-no-missing-generic-family-keyword": true,
    "function-no-unknown": true,
    "no-duplicate-selectors": true,
    "property-no-unknown": true,
    "selector-pseudo-class-no-unknown": true,
    "selector-pseudo-element-no-unknown": true,
    "string-no-newline": true,
    "unit-no-unknown": true,
  },
};
