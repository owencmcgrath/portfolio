// scripts/script.js — ALL home-page behavior in one classic script.
// Loaded (deferred) after writings-manifest.js; assumes globals
// `writingsManifest` and optionally `Lenis` (CDN, typeof-guarded).
// See AGENTS.md "scripts/script.js" before editing — subsystems share
// module-level state and some references are forward-only.
//
// Map (in file order):
//   1. Writing data ....... loadWritings/sortEntries/fetchPostBody
//   2. Month nav .......... buildMonthNav + left-rail click handler
//   3. Preview overlay .... sessions, open/close/minimize, dock tabs,
//                           drag-reorder, sessionStorage, preview Lenis
//   4. Post links ......... prefetch + click-to-preview delegation
//   5. Month list ......... renderMonth/transitionToMonth, wheel/touch paging
//   6. Pill nav ........... movePill/placePill, drag+flick physics,
//                           two-finger/trackpad swipe (switchPill)
//   7. Boot ............... loadWritings(), restore tabs, ?openPost= link

const nav = document.getElementById("pill-nav");
const pillBg = nav.querySelector(".pill-bg");
const aboutView = document.getElementById("about-view");
const writingView = document.getElementById("writing-view");
const writingContent = document.getElementById("writing-content");
const monthNav = document.getElementById("month-nav");
const monthNavList = document.getElementById("month-nav-list");
const previewOverlay = document.getElementById("preview-overlay");
const previewCard = previewOverlay.querySelector(".preview-card");
const previewDock = document.getElementById("preview-dock");
const desktopPreview = window.matchMedia("(min-width: 881px)");
const previewRed = document.getElementById("preview-red");
const previewYellow = document.getElementById("preview-yellow");
const previewGreen = document.getElementById("preview-green");
const previewPath = document.getElementById("preview-path");
const previewNarration = document.getElementById("preview-narration");

// --- 1. writing data: manifest → sorted months, fragment fetching ---

let months = [];

function monthLabelFromFolder(folderName, monthStyle = "long") {
  const [year, month] = folderName.split("-");
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleString("en-US", {
    month: monthStyle,
    year: "numeric",
  });
}

function stripLeadingComment(text) {
  const match = text.match(/^\s*<!--[\s\S]*?-->\s*\n([\s\S]*)$/);
  return match ? match[1].trim() : text.trim();
}

function sortEntries(entries) {
  const parseDate = (d) => {
    const [mm, dd, yyyy] = d.split("-").map(Number);
    return new Date(yyyy, mm - 1, dd);
  };
  return entries.slice().sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    if (a.order != null && b.order != null) {
      return a.order - b.order;
    }
    if (a.order != null) return -1;
    if (b.order != null) return 1;
    return parseDate(b.date) - parseDate(a.date);
  });
}

function loadWritings() {
  const monthsData = writingsManifest.map(({ folder, posts }) => {
    const entries = posts
      .filter((post) => !post.draft)
      .map((post) => ({
        title: post.title,
        date: post.date,
        excerpt: post.excerpt,
        pinned: !!post.pinned,
        order: post.order,
        folder,
        filename: post.file,
      }));

    return {
      folder,
      label: monthLabelFromFolder(folder),
      entries: sortEntries(entries),
    };
  });

  return monthsData
    .filter(({ entries }) => entries.length > 0)
    .sort((a, b) => b.folder.localeCompare(a.folder));
}

// Single-sourced in scripts/site-config.js (#12) — the same string
// build.js stamps into standalone post pages via {{ARTICLE_CREDIT}}.
const ARTICLE_CREDIT_HTML =
  typeof SITE_CONFIG !== "undefined" ? SITE_CONFIG.articleCreditHtml : "";

// Every off-site link opens a new tab, so following one never replaces
// the portfolio tab. Same-site links and in-page anchors (pill nav,
// footnotes) are exempt: they don't leave the site. The apex/www pair
// both count as this site (the canonical domain is www… — see DOMAIN in
// build.js) whichever host served the page, so a cross-link between
// posts authored with an absolute own-domain URL stays same-tab even
// when the apex and www hosts differ.
// Apex + www pair derived from the single-source domain (#12).
const OWN_HOSTS = (() => {
  try {
    const host = new URL(SITE_CONFIG.domain).hostname;
    return new Set([host, host.replace(/^www\./, "")]);
  } catch {
    return new Set([location.hostname]);
  }
})();

function isSameSiteLink(link) {
  try {
    const url = new URL(link.href);
    return url.origin === location.origin || OWN_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function openLinksInNewTab(container) {
  container.querySelectorAll('a[href]:not([href^="#"])').forEach((link) => {
    if (isSameSiteLink(link)) return;
    link.target = "_blank";
    link.rel = "noopener";
  });
}

const postBodyCache = new Map();

function fetchPostBody(entry) {
  const url = `content/${entry.folder}/${entry.filename}`;
  if (!postBodyCache.has(url)) {
    const request = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Couldn't load post: ${res.status}`);
      return stripLeadingComment(await res.text());
    })();
    postBodyCache.set(url, request);
    // A failed prefetch or preview must be retryable.
    request.catch(() => postBodyCache.delete(url));
  }
  return postBodyCache.get(url);
}

// --- 2. month nav (left rail on desktop, bottom rail on mobile) ---

let monthIndex = 0;
const sidebarMonthCount = 6;

function buildMonthNav() {
  const items = months
    .slice(0, sidebarMonthCount)
    .map((month, i) => {
      const shortLabel = monthLabelFromFolder(month.folder, "short");
      // A real <button>, not an href="#" placeholder link: month switching
      // is an action, not navigation, and "#" pollutes history/focus (#11).
      return `<li><button type="button" data-month-index="${i}">
        <span class="month-nav-label">${month.label}</span>
        <span class="month-nav-label-short">${shortLabel}</span>
      </button></li>`;
    })
    .join("");
  monthNavList.innerHTML = items;
  updateMonthNavActive();
}

function updateMonthNavActive() {
  monthNavList.querySelectorAll("button").forEach((link) => {
    const isActive = Number(link.dataset.monthIndex) === monthIndex;
    link.classList.toggle("active", isActive);
    if (isActive) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
}

monthNav.addEventListener("click", (e) => {
  const link = e.target.closest("button");
  if (!link) return;
  const targetIndex = parseInt(link.dataset.monthIndex, 10);
  if (targetIndex === monthIndex || transitioning) return;
  const direction = targetIndex > monthIndex ? "down" : "up";
  transitionToMonth(targetIndex, direction);
});

// --- 3. preview overlay: sessions, stoplights, minimize dock ---

const previewSessions = new Map();
let activePreview = null;
let previewOpen = false;
let previewRestoreAnimations = [];
const previewStorageKey = "portfolio-preview-tabs";

// A narration place paused via the green stoplight must also
// survive the plain-click case, which now navigates this same tab
// to the standalone page: keep {key: {time, scrollTop}} in
// sessionStorage (next to the dock-tab storage) and re-apply it
// when that article's preview is opened again, e.g. through the
// standalone page's ?openPost back-link. Only paused places are
// stored; a playing session has no place worth restoring after a
// reload and comes back paused at its last emittable time.
const narrationPlaceStorageKey = "portfolio-narration-places";
let narrationPlaces = {};
try {
  const savedPlaces = JSON.parse(
    sessionStorage.getItem(narrationPlaceStorageKey),
  );
  if (savedPlaces && typeof savedPlaces === "object" && !Array.isArray(savedPlaces)) {
    narrationPlaces = savedPlaces;
  }
} catch {
  // Narration places are a nicety; previews work without storage.
}

function saveNarrationPlaces() {
  try {
    sessionStorage.setItem(
      narrationPlaceStorageKey,
      JSON.stringify(narrationPlaces),
    );
  } catch {
    // Ignore unavailable storage.
  }
}

function narrationPlaceFor(key) {
  const place = narrationPlaces[key];
  if (!place || !Number.isFinite(place.time) || place.time <= 0) return null;
  return {
    time: place.time,
    scrollTop:
      Number.isFinite(place.scrollTop) && place.scrollTop >= 0
        ? place.scrollTop
        : 0,
  };
}

function persistNarrationPlace(session) {
  if (session.narrationTime > 0) {
    narrationPlaces[session.key] = {
      time: session.narrationTime,
      scrollTop: session.scrollTop || 0,
    };
  } else {
    delete narrationPlaces[session.key];
  }
  saveNarrationPlaces();
}

function savePreviewTabs() {
  try {
    const sessionsByTab = new Map([...previewSessions.values()]
      .filter(({ tab }) => tab)
      .map((session) => [session.tab, session]));
    const sessions = [...previewDock.children].map((tab) => sessionsByTab.get(tab));
    sessionStorage.setItem(previewStorageKey, JSON.stringify(
      sessions.map(({ key, scrollTop }) => ({ key, scrollTop }))
    ));
  } catch {
    // Previews still work when browser storage is unavailable.
  }
}

function restorePreviewTabs() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(previewStorageKey));
    if (!Array.isArray(saved)) return;
    const entries = new Map(months.flatMap(({ entries }) => entries)
      .map((entry) => [`${entry.folder}/${entry.filename}`, entry]));
    for (const item of saved) {
      const entry = entries.get(item?.key);
      if (!entry || previewSessions.has(item.key)) continue;
      const scrollTop = Number.isFinite(item.scrollTop) && item.scrollTop >= 0
        ? item.scrollTop
        : 0;
      const place = narrationPlaceFor(item.key);
      const session = {
        key: item.key,
        entry,
        scrollTop: place ? place.scrollTop : scrollTop,
        narrationState: place ? "paused" : "idle",
        narrationTime: place ? place.time : 0,
      };
      previewSessions.set(session.key, session);
      addPreviewTab(session);
    }
  } catch {
    // Ignore unavailable storage or malformed data.
  }
}

window.addEventListener("pagehide", () => {
  if (activePreview) activePreview.scrollTop = activePreview.body.scrollTop;
  if (activePreview) persistNarrationPlace(activePreview);
  savePreviewTabs();
});

function runScriptsIn(container) {
  container.querySelectorAll("script").forEach((oldScript) => {
    const newScript = document.createElement("script");
    for (const attr of oldScript.attributes) {
      newScript.setAttribute(attr.name, attr.value);
    }
    newScript.textContent = oldScript.textContent;
    oldScript.replaceWith(newScript);
  });
}

// --- Lenis smooth scrolling inside previews ---
// Each loaded preview body gets its own Lenis instance wrapped on the
// (nested) .preview-body scroller; the homepage itself never scrolls, so
// its wheel-to-change-month behavior is untouched. A single rAF loop
// drives whichever preview is active, mirroring the post pages' rAF loop.
let previewRafId = null;
function rafPreviewLenis(time) {
  previewRafId = null;
  activePreview?.lenis?.raf(time);
  if (previewOpen) previewRafId = requestAnimationFrame(rafPreviewLenis);
}
function startPreviewRaf() {
  if (previewRafId === null && previewOpen) {
    previewRafId = requestAnimationFrame(rafPreviewLenis);
  }
}
function ensurePreviewLenis(session) {
  // Only once real content is in the body: Lenis measures the wrapper's
  // scrollHeight up front, which is wrong for the loading placeholder.
  if (!session.body || session.lenis || !session.loaded) return;
  if (reduceMotion.matches || typeof Lenis === "undefined") return;
  // Lenis sets scrollTop every frame; the CSS smooth behavior on
  // .preview-body would double-smooth it.
  session.body.style.scrollBehavior = "auto";
  session.lenis = new Lenis({
    wrapper: session.body,
    content: session.body,
    lerp: 0.1,
  });
  // Late-loading images grow the content without resizing the wrapper,
  // so refresh Lenis' scroll limits when one finishes loading.
  session.body.addEventListener(
    "load",
    (e) => {
      if (e.target?.tagName === "IMG") session.lenis?.resize();
    },
    true,
  );
  startPreviewRaf();
}
function syncPreviewLenis(session) {
  ensurePreviewLenis(session);
  if (session.lenis) {
    session.lenis.resize();
    session.lenis.scrollTo(session.scrollTop, { immediate: true, force: true });
  }
  startPreviewRaf();
}
function destroyPreviewLenis(session) {
  session.lenis?.destroy();
  session.lenis = null;
}

function removePreviewTab(session) {
  session.tab?.remove();
  session.tab = null;
  previewDock.hidden = !previewDock.children.length;
}

// Reflect a session's narration state on its dock tab: the
// speaker icon (and the restore button's aria-label, so the state
// is not icon-only) shows only while that session is playing.
function syncPreviewTabNarration(session) {
  const tab = session.tab;
  if (!tab) return;
  const playing = session.narrationState === "playing";
  tab.classList.toggle("narration-playing", playing);
  tab
    .querySelector(".preview-tab-restore")
    ?.setAttribute(
      "aria-label",
      playing
        ? `Restore ${session.entry.title} (narration playing)`
        : `Restore ${session.entry.title}`,
    );
}

// Keep per-session narration state in step with the shared engine.
// narration.js emits narration:state for play/pause/end/error and
// for the programmatic pause/stop below, always carrying the
// articleKey the state belongs to (the preview button is shared
// and re-stamped, so the engine tracks the key itself).
document.addEventListener("narration:state", (event) => {
  const { state, articleKey, currentTime } = event.detail || {};
  if (!articleKey) return;
  const session = previewSessions.get(articleKey);
  if (!session) return;
  if (state === "playing" || state === "paused") {
    session.narrationState = state;
    if (Number.isFinite(currentTime) && currentTime >= 0) {
      session.narrationTime = currentTime;
    }
  } else {
    session.narrationState = "idle";
    session.narrationTime = 0;
  }
  persistNarrationPlace(session);
  syncPreviewTabNarration(session);
});

// Red-close semantics: stop outright and forget the place, so
// reopening the article starts idle. resetNarrationUI emits idle
// for a playing article (clearing it via the listener above) but
// not for a merely paused one, so clear the session here either
// way. typeof-guarded like Lenis: previews work without narration.js.
function stopPreviewNarration(session) {
  session.narrationState = "idle";
  session.narrationTime = 0;
  delete narrationPlaces[session.key];
  saveNarrationPlaces();
  syncPreviewTabNarration(session);
  if (typeof resetNarrationUI === "function") resetNarrationUI();
}

function discardPreview(session) {
  // Discarding a minimized tab that is playing must not leave
  // orphan audio playing with no visible control.
  if (session.narrationState === "playing") {
    stopPreviewNarration(session);
  } else {
    session.narrationState = "idle";
    session.narrationTime = 0;
    delete narrationPlaces[session.key];
    saveNarrationPlaces();
  }
  previewSessions.delete(session.key);
  removePreviewTab(session);
  destroyPreviewLenis(session);
  // Keep the visible body until its closing animation has finished.
  if (session !== activePreview) session.body?.remove();
  savePreviewTabs();
}

function showLoadedPreview(session) {
  if (!session.pendingHtml) return;
  session.body.innerHTML = session.pendingHtml;
  openLinksInNewTab(session.body);
  session.pendingHtml = null;
  runScriptsIn(session.body);
  session.body.scrollTop = session.scrollTop;
  session.loaded = true;
  syncPreviewLenis(session);
}

function cancelPreviewRestoreAnimations() {
  previewRestoreAnimations.forEach((animation) => animation.cancel());
  previewRestoreAnimations = [];
}

// While a preview is open it is a modal dialog (#11): the page behind it
// is inert (not focusable/clickable) where supported. The keydown trap
// below is the fallback for browsers without inert. Removed in
// slidePreviewDown before focus returns to opener/dock.
function setPreviewBackgroundInert(on) {
  [nav, document.querySelector("main"), monthNav, previewDock].forEach(
    (el) => {
      if (el && "inert" in el) el.inert = on;
    },
  );
}

// Focus trap (#11): Tab/Shift+Tab cycle within the preview card
// (stoplights, narration, focusable post content). Starting from the
// card itself (programmatic focus on open), Tab falls through to the
// first focusable, Shift+Tab wraps to the last.
previewCard.addEventListener("keydown", (e) => {
  if (e.key !== "Tab" || !previewOpen) return;
  const focusable = Array.from(
    previewCard.querySelectorAll(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.getClientRects().length);
  if (!focusable.length) {
    e.preventDefault();
    previewCard.focus({ preventScroll: true });
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (
    e.shiftKey &&
    (document.activeElement === first ||
      document.activeElement === previewCard)
  ) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});

function showPreview(session, { animate = true } = {}) {
  cancelPreviewRestoreAnimations();
  // Remove any closed bodies left behind if a new preview interrupts closing.
  previewCard.querySelectorAll(".preview-body").forEach((body) => {
    if (![...previewSessions.values()].some((item) => item.body === body)) {
      body.remove();
    } else {
      body.hidden = body !== session.body;
    }
  });
  activePreview = session;
  const path = `writings/${session.entry.folder}/${session.entry.filename}`;
  previewGreen.dataset.href = path;
  previewPath.textContent = path;
  previewPath.title = path;
  // Narration state belongs to the session, not the shared button:
  // a minimized session restored while playing keeps playing (and
  // keeps its waveform face) untouched; a session paused at a
  // place (green stoplight, or paused then minimized) is re-shown
  // paused at that time; any other showing — a newly opened
  // article above all — starts from the idle "Listen" state.
  // resetNarrationUI/restoreNarration live in narration.js (loaded
  // before this file), typeof-guarded like Lenis so a missing
  // script can't break previews.
  previewNarration.dataset.articleKey = session.key;
  previewNarration.dataset.narrationSrc = `content/${session.entry.folder}/${session.entry.filename.replace(/\.[^.]+$/, "")}.narration.mp3`;
  if (session.narrationState === "playing") {
    // Leave the engine alone. Any intervening showing of another
    // article would have reset (or restored away from) this
    // session first, clearing this state via narration:state, so
    // "playing" here means the shared element is still on this
    // article's src — resetting would restart it from zero.
  } else if (
    session.narrationState === "paused" &&
    session.narrationTime > 0 &&
    typeof restoreNarration === "function"
  ) {
    restoreNarration(previewNarration, session.narrationTime);
  } else if (typeof resetNarrationUI === "function") {
    resetNarrationUI();
  }
  if (!animate) {
    // Skip the slide-up CSS transition when a WAAPI restore animation takes over.
    previewCard.style.transition = "none";
  } else if (!previewOpen && !previewOverlay.classList.contains("closing")) {
    // Commit the closed position even when opening from a URL before first paint.
    void previewCard.offsetWidth;
  }
  previewOverlay.classList.remove("closing", "minimizing");
  previewOverlay.classList.add("open");
  if (!animate) {
    void previewCard.offsetWidth;
    previewCard.style.transition = "";
  }
  previewOpen = true;
  // Modal dialog labelling (#11): screen readers announce the open
  // article by title; the background is inert while open (removed in
  // slidePreviewDown, the common close/minimize path, before focus is
  // restored to the opener or the dock restore button).
  previewCard.setAttribute("aria-label", session.entry.title);
  setPreviewBackgroundInert(true);
  showLoadedPreview(session);
  session.body.style.scrollBehavior = "auto";
  session.body.scrollTop = session.scrollTop;
  session.body.style.scrollBehavior = "";
  syncPreviewLenis(session);
  previewCard.focus({ preventScroll: true });
}

async function openPreview(entry, opener = document.activeElement, options = {}) {
  const key = `${entry.folder}/${entry.filename}`;
  const existing = previewSessions.get(key);
  if (existing?.body) {
    showPreview(existing, options);
    return;
  }

  const body = document.createElement("div");
  body.className = "preview-body";
  body.innerHTML = `<h1>${entry.title}</h1><p class="excerpt">Loading…</p>`;
  const place = narrationPlaceFor(key);
  const session = existing ?? {
    key,
    entry,
    scrollTop: place ? place.scrollTop : 0,
    tab: null,
    narrationState: place ? "paused" : "idle",
    narrationTime: place ? place.time : 0,
  };
  Object.assign(session, { body, opener, pendingHtml: null });
  previewSessions.set(key, session);
  previewCard.append(body);
  showPreview(session, options);

  try {
    const html = await fetchPostBody(entry);
    if (previewSessions.get(key) !== session) return;
    session.pendingHtml = `<h1>${entry.title}</h1>${html}${ARTICLE_CREDIT_HTML}`;
  } catch {
    if (previewSessions.get(key) !== session) return;
    session.pendingHtml = `<h1>${entry.title}</h1><p class="excerpt">Couldn't load this post. <a href="writings/${entry.folder}/${entry.filename}">Open it instead</a>.</p>`;
  }
  if (activePreview === session && previewOpen) showLoadedPreview(session);
}

function slidePreviewDown() {
  // Un-inert before closePreview/minimizePreview move focus back out.
  setPreviewBackgroundInert(false);
  cancelPreviewRestoreAnimations();
  previewOverlay.classList.add("closing");
  previewOverlay.classList.remove("open");
  previewOpen = false;
  window.scrollTo(0, 1);
  requestAnimationFrame(() => window.scrollTo(0, 0));
}

// Every close stops narration except a minimize passing
// { keepNarration: true }: minimizePreview calls this same path
// to slide the card down, and a minimized preview must keep
// playing. Thread the intent through rather than stopping
// unconditionally here.
function closePreview({ keepNarration = false } = {}) {
  if (!activePreview) return;
  const session = activePreview;
  if (!keepNarration) stopPreviewNarration(session);
  if (session.tab) {
    session.scrollTop = session.body.scrollTop;
    savePreviewTabs();
  } else if (previewSessions.has(session.key)) {
    discardPreview(session);
  }
  slidePreviewDown();
  activePreview = null;
  const focusTarget =
    session.opener?.isConnected && session.opener.getClientRects().length
      ? session.opener
      : nav.querySelector("a.active");
  focusTarget?.focus({ preventScroll: true });
}

function minimizePreview() {
  const session = activePreview;
  if (!session) return;
  if (!desktopPreview.matches && !session.tab) {
    closePreview();
    return;
  }
  const restore = session.tab
    ? session.tab.querySelector(".preview-tab-restore")
    : addPreviewTab(session);
  session.tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  const overlay = previewOverlay.getBoundingClientRect();
  const tab = session.tab.getBoundingClientRect();
  previewCard.style.setProperty("--minimize-x", `${tab.x + tab.width / 2 - overlay.x - overlay.width / 2}px`);
  previewCard.style.setProperty("--minimize-y", `${tab.y + tab.height / 2 - overlay.y - overlay.height / 2}px`);
  previewCard.style.setProperty("--minimize-scale-x", tab.width / previewCard.offsetWidth);
  previewCard.style.setProperty("--minimize-scale-y", tab.height / previewCard.offsetHeight);
  previewOverlay.classList.add("minimizing");
  closePreview({ keepNarration: true });
  restore.focus({ preventScroll: true });
}

// Speaker glyph shown on a minimized tab while its narration is
// playing (SF Symbols-style, drawn on the same 24pt grid approach
// as the glyphs in styles/narration.css; static string, CSP-safe,
// no icon font). Decorative only — syncPreviewTabNarration puts
// the state into the restore button's aria-label as well.
const PREVIEW_TAB_SPEAKER_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.4L12 18.4c.5.4 1 .1 1-.6V6.2c0-.7-.5-1-1-.6L7.4 9.5H4Z"/><path d="M15.6 9.3a3.9 3.9 0 0 1 0 5.4M18 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`;

function addPreviewTab(session) {
  const tab = document.createElement("div");
  tab.className = "preview-tab";
  const restore = document.createElement("button");
  restore.type = "button";
  restore.className = "preview-tab-restore";
  const icon = document.createElement("span");
  icon.className = "preview-tab-narration-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = PREVIEW_TAB_SPEAKER_ICON;
  const label = document.createElement("span");
  label.className = "preview-tab-label";
  label.textContent = session.entry.title;
  restore.append(icon, label);
  restore.setAttribute("aria-label", `Restore ${session.entry.title}`);
  restore.addEventListener("click", () => {
    const tabBounds = tab.getBoundingClientRect();
    const skipMotion = reduceMotion.matches;
    openPreview(session.entry, restore, { animate: false });
    if (skipMotion) return;

    const overlay = previewOverlay.getBoundingClientRect();
    const x = tabBounds.left + tabBounds.width / 2 - (overlay.left + overlay.width / 2);
    const y = tabBounds.top + tabBounds.height / 2 - (overlay.top + overlay.height / 2);
    const scaleX = tabBounds.width / previewCard.offsetWidth;
    const scaleY = tabBounds.height / previewCard.offsetHeight;
    // Reverse the minimize transition, including its separate opacity timing.
    previewRestoreAnimations = [
      previewCard.animate([
        { transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` },
        { transform: "translate(0px, 0px) scale(1, 1)" },
      ], { duration: 350, easing: "cubic-bezier(0.75, 0, 0.6, 1)" }),
      previewCard.animate([
        { borderRadius: "50%" },
        { borderRadius: "20px" },
      ], { duration: 350, easing: "ease-out" }),
      previewCard.animate([
        { opacity: 0 },
        { opacity: 1 },
      ], { duration: 220, easing: "ease-out" }),
    ];
  });
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "preview-tab-close";
  dismiss.setAttribute("aria-label", `Close ${session.entry.title}`);
  dismiss.addEventListener("click", () => {
    discardPreview(session);
    if (session === activePreview) closePreview();
    const nextTab = previewDock.querySelector(".preview-tab-restore");
    (nextTab || nav.querySelector("a.active"))?.focus({ preventScroll: true });
  });
  tab.append(restore, dismiss);
  attachTabReorder(tab);
  session.tab = tab;
  previewDock.append(tab);
  previewDock.hidden = false;
  // A tab created by minimizing a playing preview shows the
  // speaker icon from the start, not just on the next state change.
  syncPreviewTabNarration(session);
  return restore;
}

const tabReorderThreshold = 4;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let suppressTabClick = false;

// A drag ends with a click on the tab; ignore it so the tab doesn't restore.
previewDock.addEventListener("click", (e) => {
  if (!suppressTabClick) return;
  suppressTabClick = false;
  e.preventDefault();
  e.stopPropagation();
}, true);

function slideTab(item, dx) {
  if (!dx || reduceMotion.matches) return;
  item.animate(
    [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
    { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

function attachTabReorder(tab) {
  let pointerId = null;
  let startX = 0;
  let grabX = 0;
  let translateX = 0;
  let dragging = false;

  // Keep the tab under the pointer, even after its layout slot changes.
  const followPointer = (clientX) => {
    const delta = clientX - grabX - tab.getBoundingClientRect().left;
    if (!delta) return;
    translateX += delta;
    tab.style.transform = `translateX(${translateX}px)`;
  };

  const swapWith = (clientX, insert) => {
    const tabs = [...previewDock.children];
    const lefts = new Map(tabs.map((item) => [item, item.getBoundingClientRect().left]));
    insert();
    for (const item of tabs) {
      if (item !== tab) slideTab(item, lefts.get(item) - item.getBoundingClientRect().left);
    }
    followPointer(clientX);
  };

  const updateDrag = (clientX) => {
    followPointer(clientX);
    const center = clientX - grabX + tab.offsetWidth / 2;
    const next = tab.nextElementSibling;
    const prev = tab.previousElementSibling;
    if (next && center > next.getBoundingClientRect().left + next.offsetWidth / 2) {
      swapWith(clientX, () => previewDock.insertBefore(next, tab));
    } else if (prev && center < prev.getBoundingClientRect().left + prev.offsetWidth / 2) {
      swapWith(clientX, () => previewDock.insertBefore(tab, prev));
    }
  };

  const endDrag = (e) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    if (!dragging) return;
    dragging = false;
    tab.classList.remove("dragging");
    slideTab(tab, translateX);
    tab.style.transform = "";
    translateX = 0;
    suppressTabClick = true;
    setTimeout(() => { suppressTabClick = false; }, 0);
    savePreviewTabs();
  };

  tab.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || pointerId !== null) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    grabX = e.clientX - tab.getBoundingClientRect().left;
  });
  tab.addEventListener("pointermove", (e) => {
    if (e.pointerId !== pointerId) return;
    if (!dragging) {
      if (Math.abs(e.clientX - startX) < tabReorderThreshold) return;
      dragging = true;
      tab.setPointerCapture(pointerId);
      tab.classList.add("dragging");
    }
    updateDrag(e.clientX);
  });
  tab.addEventListener("pointerup", endDrag);
  tab.addEventListener("pointercancel", endDrag);
}

previewOverlay.addEventListener("transitionend", (e) => {
  if (
    e.target.classList.contains("preview-card") &&
    e.propertyName === "transform" &&
    !previewOpen
  ) {
    previewOverlay.classList.remove("closing", "minimizing");
    previewCard.querySelectorAll(".preview-body").forEach((body) => {
      if (![...previewSessions.values()].some((session) => session.body === body)) {
        body.remove();
      }
    });
  }
});

function updateMinimizeLabel() {
  const label = desktopPreview.matches ? "Minimize" : "Close";
  previewYellow.title = label;
  previewYellow.setAttribute("aria-label", label);
}
updateMinimizeLabel();
desktopPreview.addEventListener("change", updateMinimizeLabel);
previewDock.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });

// In-page anchors inside a preview (e.g. footnote refs) scroll via Lenis
// instead of the browser's jump; without Lenis (reduced motion) the
// native anchor behavior is left alone.
previewCard.addEventListener("click", (e) => {
  const link = e.target.closest?.('a[href^="#"]');
  if (!link) return;
  const hash = link.getAttribute("href");
  if (!hash || hash.length < 2) return;
  const target = document.getElementById(hash.slice(1));
  const session = [...previewSessions.values()].find((item) =>
    item.body?.contains(target),
  );
  if (!target || !session?.lenis) return;
  e.preventDefault();
  session.lenis.scrollTo(target);
});

previewRed.addEventListener("click", () => closePreview());
previewYellow.addEventListener("click", minimizePreview);
previewGreen.addEventListener("click", (e) => {
  const href = previewGreen.dataset.href;
  if (!href) return;
  // Pause narration at its place before expanding: the standalone
  // page must not double up with home-tab audio, and returning to
  // this preview resumes from the saved time. pauseNarration's
  // narration:state event saves the time on the session (listener
  // above); persistNarrationPlace additionally records it (with
  // the scroll position) in sessionStorage for the plain-click
  // case below, which navigates this tab away. In the new-tab
  // case the preview simply stays open here, paused.
  if (activePreview) {
    activePreview.scrollTop = activePreview.body.scrollTop;
    if (typeof pauseNarration === "function") pauseNarration();
    persistNarrationPlace(activePreview);
  }
  // Plain click expands the preview to the standalone page in this tab
  // (same-site navigation — see openLinksInNewTab above); a modified or
  // middle click keeps the explicit new-tab behaviour.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) {
    window.open(href, "_blank");
  } else {
    window.location.href = href;
  }
});
previewOverlay.addEventListener("click", (e) => {
  if (e.target !== previewOverlay) return;
  if (activePreview?.tab) minimizePreview();
  else closePreview();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && previewOpen) closePreview();
});

// --- 4. post links: hover/focus prefetch, click opens preview ---

function entryForPostLink(link) {
  const idx = parseInt(link.dataset.entryIndex, 10);
  return months[monthIndex]?.entries[idx];
}

function prefetchPreview(e) {
  const link = e.target.closest(".post-link");
  if (!link || (e.relatedTarget && link.contains(e.relatedTarget))) return;
  const entry = entryForPostLink(link);
  if (entry) fetchPostBody(entry).catch(() => {});
}

writingContent.addEventListener("mouseover", prefetchPreview);
writingContent.addEventListener("focusin", prefetchPreview);

writingContent.addEventListener("click", (e) => {
  const link = e.target.closest(".post-link");
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
  e.preventDefault();
  const entry = entryForPostLink(link);
  if (entry) openPreview(entry, link);
});

// --- 5. month list rendering + slide transitions + wheel/touch paging ---

function buildMonthHtml() {
  // Post links deliberately carry no target="_blank": they're same-site,
  // plain clicks are intercepted into the preview above, ctrl/cmd/middle
  // clicks still open a new tab natively, and with JS off the link simply
  // navigates same-tab to the standalone page.
  const month = months[monthIndex];
  const itemsHtml = month.entries
    .map(
      (entry, i) => `
                    <li>
                        <a href="writings/${entry.folder}/${entry.filename}" class="post-link" data-entry-index="${i}">${entry.title}</a>
                        <span class="date">${entry.date}</span>
                        <p class="excerpt">${entry.excerpt}</p>
                    </li>`,
    )
    .join("");

  return `
                    <h1>${month.label}</h1>
                    <ul>${itemsHtml}</ul>
                `;
}

function renderMonth() {
  writingContent.innerHTML = buildMonthHtml();

  writingView.classList.remove("view-fade");
  void writingView.offsetWidth;
  writingView.classList.add("view-fade");

  if (!monthNavList.children.length) {
    buildMonthNav();
  } else {
    updateMonthNavActive();
  }
}

let transitioning = false;
let monthTransition;

function resetMonthTransition() {
  monthTransition?.abort();
  monthTransition = null;
  transitioning = false;
  writingContent.classList.remove("slide-out-up", "slide-out-down", "slide-in-up", "slide-in-down");
}

function transitionToMonth(newIndex, direction) {
  if (transitioning || newIndex === monthIndex) return;
  transitioning = true;
  monthTransition = new AbortController();
  const listenerOptions = { once: true, signal: monthTransition.signal };

  const outClass = direction === "down" ? "slide-out-up" : "slide-out-down";
  const inClass = direction === "down" ? "slide-in-up" : "slide-in-down";

  writingContent.classList.remove("slide-in-up", "slide-in-down");
  writingContent.classList.add(outClass);

  writingContent.addEventListener(
    "animationend",
    () => {
      monthIndex = newIndex;
      writingContent.innerHTML = buildMonthHtml();
      writingContent.classList.remove(outClass);
      writingContent.classList.add(inClass);
      updateMonthNavActive();

      writingContent.addEventListener("animationend", resetMonthTransition, listenerOptions);
    },
    listenerOptions,
  );
}

let scrollLocked = false;
function goToMonth(direction) {
  if (writingView.hidden || previewOpen || scrollLocked || transitioning) return;

  if (direction === "down" && monthIndex < months.length - 1) {
    transitionToMonth(monthIndex + 1, "down");
    scrollLocked = true;
    setTimeout(() => (scrollLocked = false), 700);
  } else if (direction === "up" && monthIndex > 0) {
    transitionToMonth(monthIndex - 1, "up");
    scrollLocked = true;
    setTimeout(() => (scrollLocked = false), 700);
  }
}

function handleWheel(e) {
  if (e.deltaY > 20) goToMonth("down");
  else if (e.deltaY < -20) goToMonth("up");
}

window.addEventListener("wheel", handleWheel, { passive: true });

// Keyboard month switching (#11): ArrowUp/ArrowDown page months like the
// wheel, but only from non-interactive focus — never hijack arrows while
// typing, on a link/button (pill tabs have their own arrow handling), or
// inside an open preview (goToMonth also re-checks preview/hidden state).
window.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (previewOpen || writingView.hidden) return;
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (target.closest("a,button,input,textarea,select,[contenteditable]")) return;
  e.preventDefault();
  goToMonth(e.key === "ArrowDown" ? "down" : "up");
});

// Keyboard month switching (#11): ArrowDown/ArrowUp page months like the
// wheel handler, but only from non-interactive focus on the Writing view.
// Guards: no preview open (arrows belong to its scroller/links), Writing
// visible, and never hijack arrows on links, buttons (incl. pill tabs and
// month-nav buttons, which handle their own keys), form fields, or
// editable content. goToMonth re-checks hidden/preview/transitioning.
window.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (previewOpen || writingView.hidden) return;
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (
    t.closest('a, button, input, textarea, select, [contenteditable=""]') ||
    t.isContentEditable
  ) {
    return;
  }
  e.preventDefault();
  goToMonth(e.key === "ArrowDown" ? "down" : "up");
});
let touchStartX = null;
let touchStartY = null;
window.addEventListener(
  "touchstart",
  (e) => {
    if (
      previewOpen ||
      nav.contains(e.target) ||
      monthNav.contains(e.target) ||
      previewDock.contains(e.target) ||
      e.touches.length !== 1
    ) {
      touchStartX = null;
      touchStartY = null;
      return;
    }
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  },
  { passive: true },
);
window.addEventListener(
  "touchmove",
  (e) => {
    if (previewOpen || monthNav.contains(e.target) || previewDock.contains(e.target)) return;
    e.preventDefault();
  },
  { passive: false },
);
window.addEventListener(
  "touchend",
  (e) => {
    if (previewOpen || touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const dx = touchStartX - touchEndX;
    const dy = touchStartY - touchEndY;
    touchStartX = null;
    touchStartY = null;

    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) {
      switchPill(dx > 0 ? 1 : -1);
    } else if (dy > 40) {
      goToMonth("down");
    } else if (dy < -40) {
      goToMonth("up");
    }
  },
  { passive: true },
);

// --- 6. pill nav: placement, click, drag/flick, swipe ---

function movePill(link) {
  pillBg.style.width = link.offsetWidth + "px";
  pillBg.style.transform = "translateX(" + (link.offsetLeft - 6) + "px)";
}

// Position the pill with no animation. Re-enabling the transition on a
// single rAF is racy: the callback can run before the browser has painted
// the un-animated style, so the width/transform change gets animated from
// the pill's initial 0-width state instead (seen in Safari on load as a
// half-width pill). Force a reflow to commit the placement, then wait two
// frames so at least one paint happens before transitions return.
function placePill(link) {
  pillBg.style.transition = "none";
  movePill(link);
  void pillBg.offsetWidth;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      pillBg.style.transition = "";
    }),
  );
}

// Tab semantics sync (#11): every activation path funnels through
// showView (click, flick, swipe via activatePill, and the drag-end
// showView call), so syncing aria-selected + roving tabindex here keeps
// all of them consistent. The ?openPost boot path bypasses showView and
// calls this directly.
function syncPillTabs(item) {
  nav.querySelectorAll('a[role="tab"]').forEach((tab) => {
    const selected = tab.dataset.item === item;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
}

function showView(item) {
  syncPillTabs(item);
  const target = item === "writing" ? writingView : aboutView;
  const other = item === "writing" ? aboutView : writingView;

  // Hiding Writing cancels its animation without firing animationend.
  if (transitioning) resetMonthTransition();
  other.hidden = true;
  target.hidden = false;

  if (item === "writing") {
    monthNav.hidden = false;
    if (months.length) {
      renderMonth();
    } else {
      writingContent.innerHTML = '<p class="scroll-hint">Loading writing…</p>';
    }
  } else {
    monthNav.hidden = true;
    target.classList.remove("view-fade");
    void target.offsetWidth;
    target.classList.add("view-fade");
  }
}

function activatePill(link) {
  nav.querySelectorAll("a").forEach((a) => a.classList.remove("active"));
  link.classList.add("active");
  movePill(link);
  showView(link.dataset.item);
}

nav.addEventListener("click", (e) => {
  const link = e.target.closest("a");
  if (!link) return;
  e.preventDefault();
  activatePill(link);
});

// Tablist keyboard support (#11): Left/Right move (wrapping) and activate
// the neighbouring tab, Home/End jump to the first/last — automatic
// activation, matching the instant click/drag switching. stopPropagation
// keeps the document-level ArrowUp/Down month handler out of this.
nav.addEventListener("keydown", (e) => {
  const tab = e.target.closest('a[role="tab"]');
  if (!tab) return;
  const tabs = Array.from(nav.querySelectorAll('a[role="tab"]'));
  const idx = tabs.indexOf(tab);
  let target;
  if (e.key === "ArrowRight") target = (idx + 1) % tabs.length;
  else if (e.key === "ArrowLeft") target = (idx - 1 + tabs.length) % tabs.length;
  else if (e.key === "Home") target = 0;
  else if (e.key === "End") target = tabs.length - 1;
  else return;
  e.preventDefault();
  e.stopPropagation();
  activatePill(tabs[target]);
  tabs[target].focus();
});

// Anchors are natively draggable: a real mouse press-drag (which every
// flick is) starts an HTML5 drag of the link on the first substantial
// move, firing pointercancel and swallowing the rest of the gesture
// before pointerup ever fires. Cancel dragstart so the pill owns it.
nav.addEventListener("dragstart", (e) => e.preventDefault());

// --- pill drag (iOS-style) ---
const RUBBER = 0.15;
const DRAG_THRESHOLD = 8;
const MAX_OVERSHOOT = 10;
// Release at or above this speed (px/ms, ~300px/s) counts as a flick:
// the pill switches to the neighbouring tab in the flick's direction
// even if it never travelled far enough to cross the midpoint. Slower
// releases fall back to whichever tab the pill centre ended nearest,
// and a held-still pause decays the velocity to ~0 before release.
const FLICK_VELOCITY = 0.3;
const FLICK_WINDOW_MS = 100;
let dragState = null;
let suppressClick = false;

// Velocity (px/ms) across the trailing FLICK_WINDOW_MS of pointer
// samples, ending at the release point. Samples are raw clientX, so
// rubber-band damping at the edges doesn't shrink a flick's speed.
function flickVelocity(samples, endX, endT) {
  if (!samples.length) return 0;
  let first = samples[samples.length - 1];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (endT - samples[i].t > FLICK_WINDOW_MS) break;
    first = samples[i];
  }
  const dt = endT - first.t;
  return dt > 0 ? (endX - first.x) / dt : 0;
}

function pillBaseX() {
  const active = nav.querySelector("a.active");
  return active ? active.offsetLeft - 6 : 0;
}

nav.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  suppressClick = false;
  dragState = {
    pointerId: e.pointerId,
    startX: e.clientX,
    baseX: pillBaseX(),
    x: null,
    dragging: false,
    samples: [{ x: e.clientX, t: e.timeStamp }],
  };
});

nav.addEventListener("pointermove", (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  // Record every sample (including coalesced ones a fast flick skips
  // past) so release velocity reflects the whole trailing window.
  const coalesced =
    typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
  const events = coalesced.length ? coalesced : [e];
  for (const ev of events) {
    dragState.samples.push({ x: ev.clientX, t: ev.timeStamp });
  }
  while (
    dragState.samples.length > 2 &&
    e.timeStamp - dragState.samples[0].t > FLICK_WINDOW_MS
  ) {
    dragState.samples.shift();
  }
  const dx = e.clientX - dragState.startX;
  if (!dragState.dragging) {
    if (Math.abs(dx) < DRAG_THRESHOLD) return;
    dragState.dragging = true;
    nav.classList.add("dragging");
    pillBg.style.transition = "none";
    try {
      nav.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already inactive/released — drag still works without capture.
    }
  }
  const links = nav.querySelectorAll("a");
  const min = links[0].offsetLeft - 6;
  const max = links[links.length - 1].offsetLeft - 6;
  const raw = dragState.baseX + dx;
  let x;
  if (raw < min) {
    x = Math.max(min - (min - raw) * RUBBER, min - MAX_OVERSHOOT);
  } else if (raw > max) {
    x = Math.min(max + (raw - max) * RUBBER, max + MAX_OVERSHOOT);
  } else {
    x = raw;
  }
  dragState.x = x;
  pillBg.style.transform = "translateX(" + x + "px)";
});

function endDrag(e, cancel) {
  if (!dragState || (e && e.pointerId !== dragState.pointerId)) return;
  const wasDragging = dragState.dragging;
  const x = dragState.x;
  const velocity =
    !cancel && e
      ? flickVelocity(dragState.samples, e.clientX, e.timeStamp)
      : 0;
  const flickDx = e ? e.clientX - dragState.startX : 0;
  dragState = null;

  const links = Array.from(nav.querySelectorAll("a"));
  const active = nav.querySelector("a.active");
  const activeIdx = links.indexOf(active);
  // A flick goes to the tab in its direction — or stays put when flicked
  // past the edge tab, springing home instead of rubber-banding outward.
  const flickTarget =
    Math.abs(velocity) >= FLICK_VELOCITY
      ? links[activeIdx + (velocity > 0 ? 1 : -1)] || active
      : null;

  if (!wasDragging) {
    // Too quick for a pointermove to register a drag, but fast and far
    // enough to be a flick: switch now, and swallow the click the
    // release would otherwise fire on the link under the pointer.
    if (
      !cancel &&
      flickTarget &&
      flickTarget !== active &&
      Math.abs(flickDx) >= DRAG_THRESHOLD
    ) {
      suppressClick = true;
      activatePill(flickTarget);
    }
    return;
  }
  suppressClick = true;
  nav.classList.remove("dragging");
  pillBg.style.transition = "";

  if (cancel) {
    movePill(active);
    return;
  }

  let best = flickTarget;
  if (!best) {
    const pillCenter = x + pillBg.offsetWidth / 2;
    let bestDist = Infinity;
    links.forEach((a) => {
      const dist = Math.abs(a.offsetLeft + a.offsetWidth / 2 - pillCenter);
      if (dist < bestDist) {
        bestDist = dist;
        best = a;
      }
    });
  }

  if (best && best !== active) {
    active.classList.remove("active");
    best.classList.add("active");
    movePill(best);
    showView(best.dataset.item);
  } else {
    movePill(active);
  }
}

nav.addEventListener("pointerup", (e) => endDrag(e, false));
nav.addEventListener("pointercancel", (e) => endDrag(e, true));

nav.addEventListener(
  "click",
  (e) => {
    if (!suppressClick) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClick = false;
  },
  true,
);

// --- two-finger horizontal swipe (pill nav) ---
let touchTwoStart = null;
let touchTwoLast = null;
let lastSwipeWheel = 0;

function switchPill(dir) {
  const links = Array.from(nav.querySelectorAll("a"));
  const idx = links.findIndex((a) => a.classList.contains("active"));
  const target = idx + dir;
  if (idx === -1 || target < 0 || target >= links.length) return;
  activatePill(links[target]);
}

function twoTouchMidpoint(touches) {
  return {
    x: (touches[0].clientX + touches[1].clientX) / 2,
    y: (touches[0].clientY + touches[1].clientY) / 2,
  };
}

window.addEventListener(
  "touchstart",
  (e) => {
    if (previewOpen) return;
    if (e.touches.length === 2) {
      touchTwoStart = twoTouchMidpoint(e.touches);
      touchTwoLast = touchTwoStart;
      touchStartX = null; // suppress single-finger swipe
      touchStartY = null;
    }
  },
  { passive: true },
);

window.addEventListener(
  "touchmove",
  (e) => {
    if (!touchTwoStart || e.touches.length !== 2) return;
    touchTwoLast = twoTouchMidpoint(e.touches);
  },
  { passive: true },
);

window.addEventListener(
  "touchend",
  (e) => {
    if (previewOpen) {
      touchTwoStart = null;
      touchTwoLast = null;
      return;
    }
    if (!touchTwoStart || e.touches.length >= 2) return;
    const dx = touchTwoLast.x - touchTwoStart.x;
    const dy = touchTwoLast.y - touchTwoStart.y;
    touchTwoStart = null;
    touchTwoLast = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) {
      switchPill(dx < 0 ? 1 : -1);
    }
  },
  { passive: true },
);

window.addEventListener(
  "wheel",
  (e) => {
    if (previewOpen) return;
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    if (absX > 30 && absX > absY) {
      const now = Date.now();
      if (now - lastSwipeWheel < 500) return;
      lastSwipeWheel = now;
      switchPill(e.deltaX > 0 ? 1 : -1);
    }
  },
  { passive: true },
);

// --- 7. boot: load data, restore dock tabs, ?openPost= deep link ---

months = loadWritings();
restorePreviewTabs();

const openPostParam = new URLSearchParams(window.location.search).get(
  "openPost",
);

if (openPostParam) {
  history.replaceState(null, "", window.location.pathname);
}

if (openPostParam) {
  const [targetFolder, targetFile] = openPostParam.split(":");
  const targetMonthIdx = months.findIndex((m) =>
    m.entries.some(
      (e) => e.folder === targetFolder && e.filename === targetFile,
    ),
  );

  if (targetMonthIdx !== -1) {
    monthIndex = targetMonthIdx;
    nav
      .querySelectorAll("a")
      .forEach((a) =>
        a.classList.toggle("active", a.dataset.item === "writing"),
      );
    syncPillTabs("writing");
    aboutView.hidden = true;
    writingView.hidden = false;
    monthNav.hidden = false;
    renderMonth();

    const targetEntry = months[targetMonthIdx].entries.find(
      (e) => e.folder === targetFolder && e.filename === targetFile,
    );
    if (targetEntry) openPreview(targetEntry);
  }
} else if (!writingView.hidden) {
  renderMonth();
}

// The deferred script can position the pill without waiting for images.
// Re-place it once loading settles (and on resize) so a measurement taken
// before fonts/layout stabilize corrects itself instead of staying wrong.
placePill(nav.querySelector("a.active"));
window.addEventListener("load", () =>
  placePill(nav.querySelector("a.active")),
);
document.fonts?.ready.then(() => placePill(nav.querySelector("a.active")));
window.addEventListener("resize", () =>
  placePill(nav.querySelector("a.active")),
);
