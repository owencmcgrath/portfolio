# Owen McGrath — portfolio

Static personal site (no framework): home page with About/Writing tabs and
an article-preview overlay, plus standalone article pages generated from
HTML fragments.

## Develop

```bash
npm run build          # production build → dist/ (OG images + AVIF derivatives + pages + sitemap)
npm run build:pages    # regenerate writings/ in-tree for local preview
npm run serve          # python3 -m http.server 8000 after build:pages
npm run check          # syntax-check all JS
```

Requires Node 20 (`.nvmrc`). Deployed on Vercel (`vercel.json`:
`npm run build` → `dist/`).

## Layout

- `index.html` — home page (hand-written meta/OG/JSON-LD)
- `post-template.html`, `content/<YYYY-MM>/*.html`, `scripts/writings-manifest.js` — article sources
- `scripts/script.js` — all home-page behavior; `scripts/smooth-scroll.js` — post-page scrolling
- `build.js`, `scripts/build-og.js`, `scripts/build-images.js` — build pipeline
- `styles/` — `tokens.css` (design tokens), `article.css` (shared article typography), `styles.css` (home), `blogs.css` (posts)

**Agents: read [AGENTS.md](./AGENTS.md) first** — file map (source vs
generated), how to add a post, build pipeline, and gotchas.
