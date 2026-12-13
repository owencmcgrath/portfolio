// scripts/site-config.js — single source of truth for the strings that
// must stay identical everywhere (#12): the CSP, the canonical domain,
// the bio/title meta copy, and the article + narration credit HTML.
// Previously each lived in 2–5 hand-copied places (index.html meta and
// JSON-LD, post-template.html, build.js DOMAIN, script.js credit,
// robots.txt, vercel.json headers) that had to be edited in lockstep.
//
// Dual-purpose like writings-manifest.js: a classic browser script
// (top-level const SITE_CONFIG, loaded before script.js on the home
// page — the home preview credit comes from here) AND a CommonJS
// module for the build scripts. Keep that shim. build.js asserts
// vercel.json's CSP header equals `csp` below, so the header and the
// generated meta tags can never drift apart.
//
// NOTE: index.html carries {{TOKEN}} placeholders for these values
// ({{CSP}}, {{DOMAIN}}, {{BIO_DESCRIPTION}}, {{SITE_TITLE}},
// {{JOB_TITLE}}) that the PRODUCTION build replaces in dist/index.html;
// the not-production preview serves the source file, so its meta tags
// show the literal tokens and carry no effective meta CSP (the page
// still works — meta tags are invisible). Post pages are generated in
// both modes, so their tokens are always replaced.

const SITE_CONFIG = {
  domain: "https://www.owencmcgrath.com",
  // One CSP definition: generated into both pages' meta tags AND asserted
  // against the Content-Security-Policy response header in vercel.json.
  // 'unsafe-inline' is accepted for trusted, self-authored fragments
  // (inline <script>/<style> in content/ posts) — that is the trust
  // boundary; hashing inline blocks is a separate stretch goal.
  csp: "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://va.vercel-scripts.com https://vitals.vercel-insights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://va.vercel-scripts.com https://vitals.vercel-insights.com; frame-ancestors 'none'; form-action 'none'; base-uri 'self'",
  bioDescription:
    "I am a Technical Program Manager helping risk and operations teams translate data and systems into reports and reliable automations.",
  siteTitle: "Technical Program Manager at FNBO",
  jobTitle: "Technical Program Manager",
  // Preview credit (script.js) and standalone-page credit
  // (post-template {{ARTICLE_CREDIT}}) come from this one string. The
  // narration credit discloses the AI voice; credits live outside
  // content/ fragments, so narration extraction never reads them aloud.
  articleCreditHtml:
    '<p class="article-credit">This article was written with <a href="https://cordelia.ink" target="_blank" rel="noopener">Cordelia</a>, where the text you write is the text you see.</p><p class="narration-credit">The text is mine, but the voice is not. The speech is generated using <a href="https://speechify.ai" target="_blank" rel="noopener">Speechify AI</a>.</p>',
};

// Allow build scripts (Node/CommonJS) to require() this same file that
// the browser loads as a plain script. `module` is undefined in the
// browser, so this line is a no-op there.
if (typeof module !== "undefined" && module.exports) {
  module.exports = SITE_CONFIG;
}
