# AGENTS.md — read this first

Agent guide for this repo (static personal portfolio for Owen McGrath,
owencmcgrath.com). The site owner does not hand-write code; assume the next
reader is also a coding agent. Keep changes small, verify with a build **and
in a web browser with `ardia`** (see Testing / verification), and
do not refactor this file's conventions without updating it. Issues are
likewise written for agents (see Filing GitHub issues). **Always create a
new branch for each issue/feature/unit of work before editing — never work
on `main`** (see Branch per unit of work below).

## What this is

Plain HTML/CSS/JS. No framework, no bundler, no TypeScript. Three pages
worth of runtime behavior:

1. **Home** (`index.html`) — Home / About / Writing pill-nav tabs (Home = intro + photo, About = role-by-role CV write-ups, Writing = list), writing list
   grouped by month, and an Arc-style article preview overlay with
   minimize-to-dock tabs.
2. **Standalone post pages** — generated at build time from
   `post-template.html` + fragments in `content/`, served from
   `writings/<YYYY-MM>/<file>.html`.
3. **Build pipeline** — Node scripts that generate OG images, responsive
   AVIF derivatives, post pages, and `sitemap.xml` into `dist/`.

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Full production build → `dist/` (what Vercel runs) |
| `npm run build:pages` | `node build.js` only: regenerate `writings/` + local `sitemap.xml` in the source tree for preview |
| `npm run smoke:dist` | `node scripts/smoke-dist.js`: serve `dist/` (needs a prior `npm run build`) and assert pages/fragments/assets/anchors/sitemap resolve; add `--external` to also fetch off-site links |
| `npm run lint` | ESLint over all JS + Stylelint correctness rules over `styles/**/*.css` (configs: `eslint.config.js`, `.stylelintrc.cjs`) |
| `npm run test:e2e` | Playwright browser tests (`e2e/`, Chromium) against `dist/` — pill/month/preview/narration flows; needs prior `npm run build` + one-time `npx playwright install chromium` |
| `npm run og` | `node scripts/build-og.js`: regenerate OG card images |
| `npm run narration` | `node scripts/build-narration.js`: generate missing/stale article narration MP3s via Speechify (needs `SPEECHIFY_API_KEY`, env or gitignored `.env`); `--dry-run` prints the extraction/chunking plan |
| `npm run check` | Syntax-check every JS file (`node --check`) |
| `npm test` | `node:test` unit tests (`tests/`) for the pure build/browser helpers in `scripts/build-lib.js` + `scripts/writing-helpers.js`; runs in CI after the syntax check |
| `npm run serve` | `python3 -m http.server 8000` for local preview (run `build:pages` first) |

Unit tests in `tests/` (`node:test`, `npm test`) pin the extracted pure helpers (sort/date/escape/validate/OG-priority); Playwright browser tests in `e2e/` plus the CI
smoke/HTML/Lighthouse checks below are not a substitute for the Ardia pass).
`npm run build` + eyeballing the diff of
generated output is **not** sufficient verification on its own: every change
must also be tested in a web browser with `ardia` (see Testing / verification
below). CI (`.github/workflows/validate.yml`) runs on push/PR to `main`
(plus `workflow_dispatch` and a weekly Monday `schedule`): `npm ci`,
`npm run check`, `npm run build`, `node scripts/smoke-dist.js` (serves
`dist/` and asserts every page, preview fragment, narration MP3, OG image,
local reference/anchor, and that the auto-written `dist/sitemap.xml` lists
exactly the home page + published posts), `html-validate` on the generated
pages (`.htmlvalidate.js`), and Lighthouse budgets (`.lighthouserc.cjs`,
URLs derived from the manifest). The scheduled run additionally runs the
smoke test with `--external` (off-site links; common bot-block statuses are
warnings). PR runs additionally fail on moderate+ vulnerable dependency
changes (dependency-review-action) and every run lints JS/CSS
(`npm run lint`), lints the workflows themselves (actionlint, pinned
binary verified by checksum), and runs the Playwright browser tests
against `dist/`. A separate weekly Scorecard workflow
(`.github/workflows/scorecard.yml`) publishes OpenSSF scorecard results —
informational only, **not** a required check. All GitHub Actions are
pinned to full-length commit SHAs with version comments (the repo
requires pinning; Dependabot bumps SHA + comment together). Its `build` job (status check context
`build` — the check-run/job name, *not* `build site / build`) is a
**required check** in the "Require CI" ruleset
protecting `main`: direct pushes/deletions are blocked and a PR cannot merge
until that check passes on the latest `main`-based head (admins included, no
bypass actors). If you rename the workflow/job, update the ruleset's required
context to match or the gate silently stops applying. Steps added to the
`build` job are gated automatically; a *new job* needs its own required
context added to the ruleset or it will not block merges. Node 24 (see `.nvmrc`).

## Testing / verification — Ardia required

**Everything must be tested with `ardia` in a web browser. No exceptions.**
A passing `npm run build`, a clean `dist/` diff, `curl`, or reading the code
never counts as verification on its own — do not report a change as done
until you have driven the affected page/flow in a real browser via Ardia
and confirmed it behaves as intended.

After the build steps in the Definition of done:

1. Serve the site locally (`npm run build:pages` first, then `npm run serve`;
   use a distinct port such as `python3 -m http.server 8001` when port 8000
   is already in use by another session/worktree).
2. Load the affected page with Ardia, e.g.
   `ardia browse open http://localhost:8000/ --read`
   (for a post: `http://localhost:8000/writings/<YYYY-MM>/<file>.html`).
3. Exercise the actual user flow the change touches — not just page load:
   pill-nav click/drag, month switching, opening/minimizing a preview,
   narration play/pause, a standalone post page and its back-link, etc.,
   using `ardia browse` (`click`, `fill`, `batch`, `script`, …). When shared
   CSS/JS/template code changes, check **both** the home page/preview and a
   standalone post page.
4. Confirm there are no uncaught browser errors
   (`ardia browse errors --uncaught`) and, for any visual/layout change,
   inspect the rendered result in Ardia (snapshot/`read`, and `screenshot`
   when layout matters) rather than trusting the stylesheet diff.
5. If Ardia is unreachable (e.g. exit 2) or a flow cannot be exercised,
   say so explicitly and leave the change marked unverified — never
   silently substitute a build pass, `curl`, a headless fetch, or eyeballing
   generated output for browser testing.

## Filing GitHub issues — written for agents

**Every GitHub issue in this repo is written to be picked up and implemented
by a coding agent that has never seen this conversation.** The site owner
does not hand-write code; coding agents do. Assume the reader has only the
issue body, this repo, and this file — no chat context, and no follow-up
questions to the owner to fill gaps. A vague or context-dependent issue
("fix the preview thing", "as discussed") is unfinished: do not file it.
Search open issues first and update/comment on an existing one rather than
filing a duplicate.

**Gathering the information with `ardia` is a must.** Before filing,
reproduce or inspect the problem in a real browser with Ardia (per Testing /
verification above) and paste the concrete evidence into the issue: the
URL/environment, the Ardia steps taken (`open`, `click`, `batch`, …), the
observed result (snapshot/`read` excerpt, `errors --uncaught` output,
`screenshot` for visual problems), and the expected/desired result. Never
file from code reading, `curl`, or a guess alone. Distinguish observed facts
from hypotheses and label guesses as hypotheses — the next agent must not
treat them as established. If Ardia cannot reach or exercise the thing,
say so in the issue and mark it unverified instead of presenting a guess as
a finding. No secrets, tokens, or private data in issue bodies or
screenshots. Even for build-pipeline issues, gather the user-visible effect
in the browser via Ardia where one exists.

Use this template for every issue (keep the headings; write "N/A" with a
reason rather than deleting a section the picking-up agent needs):

```markdown
## Summary
<What is wrong or desired, and why it matters, in 1–3 plain sentences.>

## Evidence (gathered with Ardia)
- Page/URL and environment: <e.g. http://localhost:8000/, production URL>
- Steps taken in Ardia: <exact actions another agent can repeat>
- Observed (actual): <snapshot/read excerpt, console errors, screenshot>
- Expected/desired: <what should happen instead>

## Scope
- Files touched: <source files only, per the File map below>
- Must not touch: <generated files, unrelated subsystems>
- Out of scope: <explicit non-goals>

## Implementation notes
- Relevant code: <file paths + symbols/section banners in AGENTS.md/code;
  avoid line numbers, which go stale>
- Constraints/hypotheses: <hard-won quirks, unverified guesses so labelled>
- Dependencies/order: Blocked by #N · Blocks #N · Part of epic #N
  <parallel-safe only if "Files touched" is disjoint from siblings,
  otherwise sequential — see the worktree section below>

## Acceptance criteria
- [ ] <What to open/click in Ardia and what must be seen to pass>
- [ ] `npm run check` and `npm run build` pass; `dist/` diff shows only
      intended generated changes
```

Keep each issue to one worktree / one branch / one PR and small enough to
verify in a single Ardia pass; split larger work into sub-issues under a
tracking epic and check them off there after merge (see below). Update the
issue body or comments as findings change — never leave stale instructions
behind for the next agent.

## Branch per unit of work — mandatory (one worktree per session)

**Every issue/feature/unit of work gets its own new branch, created
before any edit: one session = one worktree = one branch = one
issue/PR.** Branch from a freshly fetched `origin/main`, name it
`<type>/<slug>` (e.g. `docs/branch-per-unit-of-work`), and land it as a
PR to `main`. Never commit to `main`, never reuse another issue's
branch, never pile unrelated units of work onto one branch, and never
open a PR from `main`. This applies even to solo, small, or docs-only
changes and to features with no GitHub issue yet (slug from the feature
name) — "it's a quick fix" is not an exception.

If you find yourself on `main` (or on another issue's branch) before
editing, stop and create the branch first. The usual path is a separate
worktree (below); if this checkout is exclusively yours and no other
session/worktree is active in it, `git checkout -b <type>/<slug>` in
place is enough — and if you already made edits on `main`, that same
command carries the uncommitted changes onto the new branch before you
commit. Never run two agents/sessions in the same checkout folder:
sessions in one folder share HEAD, the index, uncommitted changes, and
generated output (`dist/`, `writings/`), so a branch switch, stash, or
build in one silently changes the other's work. A git worktree is a
separate folder checking out a separate branch; sessions in different
worktrees only share committed history.

Setup (from the main checkout, then open the session *in the new folder*):

```sh
git fetch origin
git worktree add ../portfolio-<issue> -b <type>/<slug> origin/main
cd ../portfolio-<issue>
npm ci   # once per worktree; node_modules is not shared
```

Branch: `<type>/<slug>` matching commit-prefix style (e.g.
`perf/dist-and-gsap` for epic #6 sub-issue #8). A tracking-epic branch
(e.g. `chore/codebase-improvement-backlog` for #6) is a marker only —
never do the actual work on it; each sub-issue gets its own new
branch/PR to `main` and is checked off on the epic after merge.

Rules while a worktree is active:

- Stay on your branch in your folder. Do not switch branches or
  `git stash` (the stash is shared across worktrees — use a WIP commit
  on your own branch instead).
- Uncommitted changes are invisible to other worktrees (they start clean
  from `origin/main`). Commit/merge before expecting work elsewhere.
- `npm run serve` hardcodes port 8000; concurrent previews need distinct
  ports, e.g. `python3 -m http.server 8001` in that worktree.
- Run the Definition of done in your own worktree; its `dist/` diff is
  meaningful precisely because no other session writes there.

Parallel vs sequential:

- Parallel sessions only when the issues' "files touched" lists are
  disjoint. Shared-file siblings merge sequentially, then each remaining
  worktree rebases before continuing:
  `git fetch origin && git rebase origin/main` (inside that worktree).
- Current example — epic #6: `build.js` sub-issues (#8 → #9 → #10 → #12 →
  #15 → #16) and `scripts/script.js` sub-issues (#11, #13 → #14) are
  sequential chains; see #6 for the full order and blocked-by links.

Cleanup after merge:

```sh
git worktree remove ../portfolio-<issue>
git branch -d <type>/<slug>
git worktree list   # audit active worktrees/branches
```

## File map — source vs generated (critical)

**Edit only the SOURCE files.** These look editable but are generated —
never hand-edit them:

| Generated (do not edit) | Produced by | Source of truth |
|---|---|---|
| `writings/<YYYY-MM>/*.html` | `build.js` | `content/<YYYY-MM>/*.html` + `post-template.html` + `scripts/writings-manifest.js` |
| `sitemap.xml` (root and `dist/`) | `build.js` | manifest |
| `dist/**` | `npm run build` | everything else |
| `images/*-<300\|600\|900>w.avif`, `content/**/*-<that>.avif/.webp` | `scripts/build-images.js` | the unsuffixed source image |
| `images/og-portfolio.jpg`, `content/<folder>/<base>.og.jpg` | `scripts/build-og.js` | manifest titles (`.og.jpg` files are generated **but tracked in git** — leave them tracked; just never hand-edit, rebuild instead) |
| `content/<folder>/<base>.narration.mp3` + `.narration.json` sidecar | `scripts/build-narration.js` | fragment text + manifest title via Speechify API (generated **but tracked in git**, like `.og.jpg` — never hand-edit; regenerate with `npm run narration`) |

Source files:

- `index.html` — home page (meta/OG/JSON-LD are hand-written here; see gotchas)
- `post-template.html` — post page template with `{{PLACEHOLDER}}` tokens
- `content/<YYYY-MM>/*.html` — article body **fragments** (see "Adding a post")
- `scripts/writings-manifest.js` — post registry: title/date/excerpt/draft/order/pinned (schema documented at top of file)
- `scripts/build-lib.js` — build-side pure helpers extracted from `build.js`
  (#13): escaping, JSON-LD, date conversion, OG lookup, manifest validation,
  writing-list rendering, sitemap. Required by `build.js`, unit-tested, never
  shipped to the browser
- `scripts/writing-helpers.js` — pure browser helpers extracted from
  `scripts/script.js` (#13: month labels, sortEntries, comment stripping,
  flick velocity), loaded by `index.html` before `script.js` as a classic
  script and also require()-able by `tests/` (dual shim)
- `tests/` — `node:test` unit suites for `build-lib.js` + `writing-helpers.js`
  (`npm test`); a sort-parity test pins build-time vs runtime list order
- `scripts/script.js` — **all** remaining home-page behavior in one file (see below)
- `scripts/smooth-scroll.js` — runtime script for standalone post pages (Lenis driven by a plain rAF loop, mirroring the preview's `rafPreviewLenis` in script.js — no GSAP/ScrollTrigger); **not** a build script despite living in `scripts/`
- `scripts/narration.js` — runtime narration UI + playback shared by preview + standalone pages; round button flips play (idle/paused) ↔ waveform (playing, pause glyph on hover/focus) via `aria-pressed`, emits a bubbling `narration:toggle` event, and drives one shared `<audio>` element over the build-time MP3s (src stamped per button: `data-narration-src` by script.js/build.js, else derived from `data-article-key`). Exposes `window.resetNarrationUI()` (also stops audio), `window.pauseNarration()` (pauses keeping position) and `window.restoreNarration(button, time)` (re-shows a button paused at a saved time), all typeof-guarded, and emits a bubbling `narration:state` event (`{state, articleKey, currentTime}`) on every play/pause/end/error/stop. script.js keeps that state per preview session and ties it to the stoplights: red/Escape/backdrop close stops and clears the place, green pauses keeping the place (also persisted in sessionStorage so the same-tab expand + back-link return resumes there), and yellow minimize keeps playing — a restored playing session is not reset, and the minimized dock tab shows a speaker icon (plus a "(narration playing)" aria-label qualifier) only while its session plays. A newly opened different article still starts idle
- `scripts/build-og.js`, `scripts/build-images.js`, `scripts/build-narration.js` — build steps (see pipeline)
- `scripts/smoke-dist.js` — CI/local smoke test for a production `dist/` build (see Commands); add new JS files like it to the `check` script's explicit list or they escape syntax-checking
- `.htmlvalidate.js` — html-validate config for CI; validates generated pages only (`dist/index.html`, `dist/writings/**`), never raw fragments (they aren't standalone documents) — the one sanctioned inline-`<style>`-in-fragment is suppressed by targeted disable comment in that fragment, not by disabling the rule globally
- `.lighthouserc.cjs` — Lighthouse CI budgets (performance ≥0.75, accessibility/best-practices/SEO ≥0.90, median of 3 runs) over home + every published post; reports upload as the `dist` CI artifact. `html-validate`/`@lhci/cli` were pinned to the last Node-20-compatible majors (10.x / 0.15.x) until the Node 24 bump — newer majors (11.x / 0.16.x) require Node ≥22 (html-validate 11: `^22.22.0 || >=24.8.0`), so never bump them past what `.nvmrc` provides
- `eslint.config.js` + `.stylelintrc.cjs` — lint configs (`npm run lint`): ESLint recommended correctness rules (browser scripts vs CommonJS build scripts have separate global sets; CDN globals like `Lenis` declared there) and Stylelint *correctness-only* rules (unknown properties, invalid hex, duplicate selectors — no formatting rules; `.editorconfig` owns indent). Stylelint is pinned to 16.x (18 needs Node ≥22 — no longer blocked by the Node 24 pin, but bump separately); ESLint 10.x needs ^20.19 || ^22.13 || >=24
- `playwright.config.js` + `e2e/site.spec.js` — browser tests driving the real flows (pill/month switching, preview open/minimize/restore/close, `?openPost` deep link, standalone footnotes/narration/back-link) against `dist/` on an ephemeral python server; add new JS files (incl. specs) to the `check` script list
- `.github/workflows/scorecard.yml` — weekly OpenSSF Scorecard (SARIF to code scanning + published results), informational only, not a required check
- `.github/pull_request_template.md` — PR checklist mirroring the Definition of done below
- `LICENSE` — MIT (portfolio code may be reused with attribution)
- `.github/dependabot.yml` — weekly grouped minor/patch npm updates + weekly GitHub Actions updates (Dependabot PRs are gated by the same required `build` check; for SHA-pinned actions it bumps SHA + version comment together)
- `build.js` — post-page + sitemap + `llms.txt` generator, production copy to `dist/`
- `llms.txt` (generated, gitignored like `sitemap.xml`) — plain-text index for AI agents (#50, llmstxt.org): bio, résumé/profile links, then every non-draft post newest-first with ISO date, excerpt and absolute URL, built by `buildLlmsTxt` in `scripts/build-lib.js` from the manifest + `site-config.js`. Both page types point to it with `<link rel="describedby" href="/llms.txt">`. Index only, no per-post Markdown copies; it points to `llms-full.txt` first
- About tab (`#about-view` in `index.html`) — hand-written write-ups between `<!-- ABOUT:START -->`/`<!-- ABOUT:END -->`, one `.cv-group` per place (FNBO, Creighton University, Pattern, Education, Skills, Certifications). That block is the single source for the tab AND the "Experience, in Owen's words" section of `llms-full.txt` (`extractAboutHtml`; build fails if the markers vanish). Paged like Writing: the `#about-nav` rail (reuses `.month-nav` styles; `showView` shows it only on About, `showAboutGroup` in `home-month-nav.js` switches the visible group) shows one group at a time; multi-role pages also get a runtime-built numbered role index (`buildAboutIndexes`, `.cv-index`) carrying the dates, so `.has-index` hides the per-role `.cv-meta` lines (the index is JS-only, so no-JS and llms-full keep the source dates). Wheel/touch/ArrowUp-Down page between groups via `switchAboutGroup` — boundary-aware, so a tall page (FNBO) scrolls its content first and pages at the edge; `resetAboutPaging` (from `showView`/`showAboutGroup`) cancels in-flight slides. The visible group scrolls inside `.about-cv` (body is `overflow:hidden`; `home-month-list.js` exempts the panel and rail from the global touchmove `preventDefault`). No-JS stacks all groups and hides the rail. Keep its facts in line with `content/resume.md`
- `llms-full.txt` (generated, gitignored) — the whole site in ONE file for agents that won't follow links inside a fetched file (ChatGPT) or read PDFs poorly: bio, links, résumé text, then every non-draft post's full text as Markdown (`buildLlmsFullTxt` + `fragmentToMarkdown` in `scripts/build-lib.js`; regex-based, covers the markup fragments use — extend it if a fragment adds new elements). Linked via `<link rel="alternate" type="text/plain">` on both page types and copied by "Copy for Agents"
- `content/resume.md` — plain-text mirror of `owen-mcgrath-resume.pdf` for `llms-full.txt` (build input, not shipped). Its `source-sha256` comment must equal the PDF's sha256 or `build.js` fails: when the PDF changes, update the text and the hash together
- `scripts/agent-copy.js` — home-page "Copy for Agents" link (bottom right, muted, `.agent-copy` in `styles.css`): copies a one-line prompt pointing an agent at `/llms-full.txt` and shows a "Copied" toast (`#agent-copy-toast`, `role="status"`). Static at rest — no intro pulse/animation. Shown on the Home and About tabs (hidden while Writing is showing, via `body:has(#writing-view:not([hidden]))`). Home page only — post pages already use bottom right for the narration button
- `styles/tokens.css` — CSS custom properties (light/dark), incl. `--font-sans`/`--font-mono`
- `styles/article.css` — shared long-form article typography for both `.post-body` (standalone pages) and `.preview-body` (home previews); loaded tokens → article → page stylesheet
- `styles/styles.css` — home page + preview overlay chrome + dock + month nav
- `styles/blogs.css` — standalone post-page container/back-link (article typography is in `article.css`)
- `styles/narration.css` — shared "Listen" button appearance (frosted-glass pill mirroring the preview dock tabs); page stylesheets keep only positioning (absolute bottom-right in `.preview-card` in `styles.css`, fixed bottom-right in `blogs.css`). Loaded tokens → article → narration → page in both `index.html` and `post-template.html`; the whole `styles/` dir is already in `build.js` `publicPaths`, so no build change needed for CSS (JS **is** listed individually — add new runtime scripts there)
- `vercel.json` — deploy config (headers only; build/output settings at top)
- `images/` — site images; `favicon.svg`, `robots.txt`, `owen-mcgrath-resume.pdf` at root

## Build pipeline (order matters)

`npm run build` = `build-og.js` → `build-images.js` → `build-narration.js` → `build.js --production`

1. **build-og.js** writes `images/og-portfolio.jpg` (home card) and
   `content/<folder>/<base>.og.jpg` per manifest post (skip `draft: true`),
   **write-if-changed**: cards render to buffers and are only written when
   bytes differ (unchanged cards log `skip (unchanged)` and keep their
   mtime — tracked `.og.jpg` files no longer churn on every rebuild; a
   one-time rewrite may still occur when sharp's bytes drift from the
   committed files). A hand-made `<base>.og.{png,jpeg,webp}` is preserved
   unless `--force` (generation skips that post). Selection is the
   inverse trap of before (#15): generated `.og.jpg` **wins** in
   `findOgImage` (now in `scripts/build-lib.js`); if hand-made assets also
   exist for the same post the build warns that they are shadowed. To use
   a hand-made card instead, delete the generated `.og.jpg`.
2. **build-images.js** generates `-300w/-600w/-900w.avif` derivatives for
   (a) the manual allowlist `RESPONSIVE_IMAGES` (currently just the
   light + dark about-page headshots — add an entry when a standalone
   `images/` file gets a `srcset`), and (b) **every** source image
   auto-discovered under
   `content/`. Skips `*.og.*` and existing `*-<n>w` derivatives. Skips
   upscaling and up-to-date outputs (mtime check).
3. **build-narration.js** generates `content/<folder>/<base>.narration.mp3`
   (+ `.narration.json` sidecar) per non-draft post via the Speechify API
   (`POST /v1/audio/speech`, model `simba-3.5`, voice `dorian`, format
   `mp3_24000_64` — all env-overridable: `SPEECHIFY_VOICE_ID`,
   `SPEECHIFY_MODEL`, `SPEECHIFY_OUTPUT_FORMAT`, `SPEECHIFY_API_URL`).
   Extraction: title + fragment text (script/style, `<sup>` footnote
   markers, `.book-isbn` widgets, and bare ISBN numbers dropped;
   footnote bodies read last), chunked to ≤1800 chars
   (API limit 2000/request), MP3 chunks concatenated via ffmpeg stream
   copy (raw-concat fallback). Cache: sha256 of text+voice+model+format
   in the sidecar; unchanged posts are skipped. At runtime the
   waveform bars are driven by a WebAudio analyser on the playing
   audio. **The API key is
   build-time-only** (env or gitignored `.env`, which the script loads
   itself) — never in browser code. Without a key it warns and skips, so
   keyless CI reuses the committed MP3s. MP3s ship to `dist/content/…`
   via the existing non-HTML copy; same-origin audio is allowed by the
   pages' CSP `default-src 'self'` (no `media-src` needed).
4. **build.js** — first runs fail-fast manifest/content validation
   (`validateManifest`, aggregated errors, exit 1 before any output is
   written — in production, before `dist/` is wiped): required
   file/title/date/excerpt, real `MM-DD-YYYY` dates matching the folder
   month, fragment exists, no duplicate entries, fragments contain no
   `<html>/<head>/<body>/<h1>` (the template supplies them), and fragment
   `<img>`s exist beside the fragment with non-empty `alt`. Drafts are
   validated too. A missing fragment mid-generation is a hard error, not
   warn-and-skip. Non-production: writes pages to `writings/` in-tree.
   Production (`--production`): wipes `dist/`, copies only `publicPaths`
   (edit that list when adding a new public file!), filters out `content/`
   HTML fragments and the `RESPONSIVE_IMAGES` source masters from
   `scripts/build-images.js` (build inputs only — pages reference their
   `-300w/-600w/-900w` derivatives; `content/` masters still ship as
   `<img src>` fallbacks), then writes generated pages to `dist/writings/` **and**
   copies each fragment to `dist/content/<folder>/<file>` (the preview
   overlay fetches fragments at runtime — this copy is load-bearing).
   Production also replaces the `<!--BUILD:WRITING_LIST-->` token in
   `dist/index.html` with a build-time rendered list of every non-draft
   post (`buildWritingListHtml`, sort parity with script.js
   `loadWritings`/`sortEntries` — keep in sync), so posts are linkable
   with JS off (a `<noscript>` style in `index.html` unhides
   `#writing-view`); non-production leaves the token and script.js
   renders as before. Production then **fingerprints + minifies**
   first-party CSS/JS (#16): esbuild transform (no bundling), content-hash
   filenames (`styles/<name>.<hash8>.css`, `scripts/<name>.<hash8>.js`),
   references rewritten in all generated/copied HTML, originals removed —
   deterministic (same bytes → same hash). `vercel.json` serves
   `/styles/(.*)` and `/scripts/(.*)` with year-long immutable
   `Cache-Control`; HTML stays revalidating and no unhashed file remains
   under those paths in `dist/`. Non-production preview is untouched and
   keeps referencing source files. Always writes `sitemap.xml` to the
   output dir.

## Adding a post (the common task)

1. Create `content/<YYYY-MM>/<slug>.html` where `<YYYY-MM>` is the
   publication month folder (e.g. `2026-12`) and `<slug>` is lowercase
   kebab-case. The file is a **fragment**: no `<html>/<head>/<body>`, no
   `<h1>` title (the template/preview supply it). Just body markup:
   `<p>`, `<h2>`, `<a>`, footnotes as `<sup><a href="#fn1" id="fnref1">`
   plus `<ol class="footnotes"><li id="fn1">…`, etc. (copy an existing
   post). A leading `<!-- comment -->` is stripped by the preview.
2. Images: drop them in the same folder. Any raster image there is
   auto-discovered by build-images.js for `srcset`
   (`<name>-300w.avif` etc.) — reference the **unsuffixed source** in
   `src` and the suffixed derivatives in `srcset`. OG covers are separate
   (step 4).
3. Register in `scripts/writings-manifest.js` under the matching
   `folder` (create the month object if needed): `file` (exact filename),
   `title`, `date` (`MM-DD-YYYY`, drives sort + `datePublished`),
   `excerpt` (list view + meta description + JSON-LD — required), optional
   `draft: true` (hides everywhere, skipped by build; leave `false`/omit
   to publish), `pinned: true`, `order: <n>`. Manifest array order does
   **not** matter — the runtime sorts months newest-first by folder and
   posts by pinned → order → newest date.
4. OG image: optional. Omit it and `build-og.js` generates
   `<slug>.og.jpg` from the title on next build. To hand-supply one,
   save `<slug>.og.{png,jpg,webp}` in the folder. Narration works the
   same way: `npm run build` (or `npm run narration`) generates
   `<slug>.narration.mp3` + sidecar from the fragment text when the
   sidecar hash is stale — commit both generated files. Editing a
   fragment's text beyond whitespace invalidates the hash and
   regenerates on the next keyed build (a keyless build just warns,
   and the button falls back to idle if the MP3 is missing).
5. Post-specific CSS/JS is allowed inline: `<style>`/`<script>` inside the
   fragment (see `what-i-read-in-2026.html` for the ISBN copy-button
   pattern). Caveats: inline `<script>` in previews is re-executed by
   `runScriptsIn()` in script.js; inline `<style>` applies page-wide.
6. Run `npm run build`. Commit: fragment, manifest change, and the
   generated `<slug>.og.jpg` (+ any source images). Do **not** commit
   `writings/`, `dist/`, `sitemap.xml`, or `*-<n>w` derivatives (gitignored).

## Home-page scripts — the former `script.js` monolith, split (#14)

The old ~1,400-line `scripts/script.js` is split along its original
section banners into classic scripts loaded by `index.html` in this
order (defer preserves it): `scripts/home-data.js` (§1 DOM refs +
writing data: `loadWritings`/`fetchPostBody`, `postBodyCache`,
same-site link helpers) → `scripts/home-month-nav.js` (§2 month rail)
→ `scripts/home-preview.js` (§3 preview overlay/sessions/dock/Lenis;
owns `previewSessions`, `activePreview`, `previewOpen`,
`previewRafId`, `narrationPlaces`) → `scripts/home-post-links.js` (§4
prefetch/click delegation) → `scripts/home-month-list.js` (§5
render/transitions, `transitioning`, `scrollLocked`, wheel/touch/
keyboard month paging) → `scripts/home-pill-nav.js` (§6 pill
placement/drag/flick/swipe, tab keyboard; owns drag state) →
`scripts/home-boot.js` (§7 boot last: `months = loadWritings()`,
restore tabs, `?openPost=` deep link, pill placement listeners).
Pure helpers live in `scripts/writing-helpers.js` (loaded before
`home-data.js`).

**How the split stays safe:** there are no modules/`init()` calls to
reorder — top-level `const`/`let`/`function` bindings are shared
lexical globals across classic scripts, declarations keep their
original owner file, and every cross-file call happens inside an
event handler or in boot (last), after all files have executed.
**Do not** add top-level calls in §§2–6 that touch another section's
bindings (TDZ ReferenceErrors), and do not rename/move state between
files without checking eslint's per-file `globals` in
`eslint.config.js` (each home file declares the bindings owned by the
others). The assembled bodies are byte-identical to the pre-split
monolith (verified at split time); why-comments moved verbatim with
their code. The `node:test` suites pin the pure helpers; the
Playwright suite + Ardia pass are the regression gate for the
interaction wiring — run both after touching any home-*.js file.

DOM contract: element IDs/classes in `index.html` (`#pill-nav`,
`#home-view`, `#about-view`, `#writing-view`, `#writing-content`, `#month-nav`, `#about-nav`,
`#preview-overlay`, `#preview-dock`, stoplights `#preview-red/-yellow/-green`,
`#preview-path`, `#preview-narration`) and CSS class hooks are
load-bearing — `home-data.js` queries them at top level, so renaming
an ID breaks the whole page. Globals assumed: `writingsManifest` and
`siteConfig` (loaded before the home files) and `Lenis` (CDN; guarded
with `typeof` checks — preserve the guards).

## Gotchas / invariants

- **Article styles have a single source**: long-form typography (incl.
  footnotes and the article credit) lives in `styles/article.css` with
  combined `.post-body …, .preview-body …` selectors, loaded after
  `tokens.css` and before the page stylesheet in both `index.html` and
  `post-template.html`. Change article typography there only. Per-context
  differences are `--article-font-size`/`--article-line-height` (standalone
  19px/1.65, dropping to 17px at ≤720px; preview 17px/1.6); preview padding
  stays in the `.preview-body` chrome block in `styles.css`, and the post
  container/back-link stays in `blogs.css`. The new file needs no
  `build.js` change — `publicPaths` already copies the whole `styles/` dir.
- **Site strings are single-sourced in `scripts/site-config.js`**
  (`SITE_CONFIG`: domain, CSP, bio description, site/job titles, article
  credit HTML; dual browser-global + CommonJS like the manifest). Meta/
  JSON-LD in `index.html` and the CSP/credit in `post-template.html` carry
  `{{TOKEN}}` placeholders (canonical/og/JSON-LD domain, description,
  og/twitter title+description, `{{CSP}}` metas, `{{ARTICLE_CREDIT}}`)
  that `build.js` replaces from the config — post pages in both modes,
  `index.html`/`robots.txt` in production only (the source preview shows
  literal tokens in invisible meta tags and has no effective meta CSP;
  the build fails if a token survives or if `vercel.json`'s
  `Content-Security-Policy` response header differs from `SITE_CONFIG.csp`
  — the header is what actually enforces `frame-ancestors`). The visible
  bio lede in `index.html` is prose content, intentionally left literal.
  `script-src` allowlists the CDNs (jsDelivr, Vercel insights) — new
  external scripts need CSP changes in `site-config.js` + `vercel.json`
  (the assertion fails the build until both match). The Cordelia article
  credit + Speechify narration credit come from `articleCreditHtml` for
  both previews (`ARTICLE_CREDIT_HTML` in script.js) and standalone pages
  (`{{ARTICLE_CREDIT}}`); the narration credit discloses the AI voice
  (speechify.ai) — credits live outside fragments, so narration
  extraction never reads them aloud. `'unsafe-inline'` stays in the CSP
  for trusted, self-authored inline fragment scripts/styles — that is
  the trust boundary (hashing them out is a separate stretch goal).
  Runtime helpers duplicated between script.js and smooth-scroll.js
  (new-tab links, anchor scrolling) were deliberately NOT deduped in
  #12 — deferred as too invasive for that PR; revisit with #14.
- Every off-site link opens in a new tab (`target=_blank rel=noopener`),
  applied at runtime by `openLinksInNewTab()` (home) and smooth-scroll.js
  (posts); same-site links and in-page `#anchors` are exempt — don't
  force `_blank` on them. Same-site means resolving same-origin against
  `location`, plus the `owencmcgrath.com`/`www.owencmcgrath.com` pair:
  both hosts count as this site whichever served the page, so absolute
  own-domain cross-links stay same-tab across the apex/www pair.
  Exception: the résumé PDF (`owen-mcgrath-resume.pdf` in `index.html`)
  deliberately keeps `target="_blank"` so the browser PDF viewer doesn't
  replace the portfolio tab. The preview green stoplight ("Open full
  page") follows the same rule: a plain click navigates same-tab to the
  standalone page; only a modified/middle click opens a new tab. Don't
  remove the off-site rule.
- `vercel.json` `outputDirectory: dist`, `buildCommand: npm run build` —
  Vercel never serves the source tree. Local `node build.js` output
  (`writings/`) exists only for preview.
- `package.json` has no bundler step: browsers load these exact files.
  `scripts/writings-manifest.js` doubles as browser global + CommonJS
  module (`if (typeof module !== "undefined")…`) — keep that shim.
- Favicon: `favicon.svg` at root, referenced relatively from both pages
  (`favicon.svg` vs `../../favicon.svg`).

## Style conventions

- No formatter/linter is enforced, but match surrounding code:
  2-space indent in JS/JSON, 4-space in HTML/CSS (see `.editorconfig`).
- JS build scripts are CommonJS (`require`, `__dirname`); browser scripts
  are plain classic scripts (no modules/imports — CSP `script-src 'self'`).
- Comments in this repo explain *why* (browser quirks, race conditions).
  Preserve them when editing; they encode hard-won fixes (pill placement
  double-rAF, native anchor drag cancel, Lenis double-smoothing, …).
- Commit style: conventional-ish prefixes from git history
  (`feat(nav):`, `fix(writing):`, `fix(links):`).

## Definition of done for a code change

1. The work was done on a new branch created for this single
   issue/feature/unit of work (see Branch per unit of work) — not on
   `main` and not on another issue's branch — and the PR/`main` history
   shows no direct commits to `main` for it.
2. `npm run check` passes (syntax).
3. `npm run build` passes; diff `dist/writings/**` against a previous
   build (saved `dist/` copy or a clean worktree — not `git stash` while
   other worktrees are active; the stash is shared across worktrees) to
   confirm only intended generated changes.
4. The change is tested in a web browser with `ardia` per Testing /
   verification above: the affected page/flow is exercised, no uncaught
   errors, and the rendered result inspected. If Ardia testing was not
   possible, the change is explicitly reported as unverified.
5. New public runtime files are added to `build.js` `publicPaths`;
   new standalone responsive images to `build-images.js` `RESPONSIVE_IMAGES`.
6. If you changed a duplicated string (bio, CSP, credit, domain), you
   changed **every** copy listed under Gotchas.
7. This file updated if you changed workflows, file roles, or conventions.
