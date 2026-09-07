# Portfolio

Static portfolio and writing site. Vercel runs the build automatically on every push.

## Add an article

Create an article scaffold:

```bash
node scripts/new-article.js \
  --title "Article Title" \
  --date 2026-09-07 \
  --excerpt "Short summary shown in the article list."
```

Write the article body in the generated `content/YYYY-MM/slug.html` file using HTML fragments.

Generate responsive images, article HTML, and `sitemap.xml`:

```bash
npm run build
```

Validate article metadata, local links, generated pages, and sitemap:

```bash
npm run validate
```

Push changes to GitHub after validation. Vercel automatically runs the build and deploys the site.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run build` | Generate image derivatives, article pages, and sitemap |
| `node build.js` | Generate article pages and sitemap without image processing |
| `npm run validate` | Validate manifest entries, links, generated pages, and sitemap |
| `node scripts/new-article.js ...` | Create article file and manifest entry |

Generated `writings/`, `sitemap.xml`, and responsive image derivatives are ignored by Git and recreated during builds.
