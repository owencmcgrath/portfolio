## Summary

<!-- What changed and why, in 1-3 plain sentences. -->

## Verification

- [ ] `npm run check` passes
- [ ] `npm run build` passes and CI `build` check is green
- [ ] Tested in a browser (Ardia and/or the Playwright suite in `e2e/`):
      affected flow exercised, no uncaught errors — or say why not possible
- [ ] No generated files hand-edited (`writings/`, `dist/`, `sitemap.xml`,
      `*-<n>w` derivatives; OG/narration files regenerated, not edited)
- [ ] Duplicated strings updated everywhere they live (bio/meta/JSON-LD,
      CSP in both pages + `vercel.json`, article/narration credits, DOMAIN)
- [ ] New JS files added to the `check` script; new public runtime files
      added to `build.js` `publicPaths`
