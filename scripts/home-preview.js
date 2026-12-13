// scripts/home-preview.js — section 3 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// Preview overlay: sessions, stoplights, minimize dock, narration ties.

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

