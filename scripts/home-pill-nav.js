// scripts/home-pill-nav.js — section 6 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// Pill nav: placement, click, drag/flick physics, swipe/trackpad switching, tab keyboard support.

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
  // Three tabpanels (Home · About · Writing): show the chosen one and
  // hide the rest. Unknown items fall back to Home.
  const views = { home: homeView, about: aboutView, writing: writingView };
  const target = views[item] || homeView;

  // Hiding Writing cancels its animation without firing animationend.
  if (transitioning) resetMonthTransition();
  // Same for an in-flight About page slide.
  resetAboutPaging();
  for (const view of Object.values(views)) view.hidden = view !== target;

  if (item === "writing") {
    monthNav.hidden = false;
    aboutNav.hidden = true;
    if (months.length) {
      renderMonth();
    } else {
      writingContent.innerHTML = '<p class="scroll-hint">Loading writing…</p>';
    }
  } else {
    monthNav.hidden = true;
    aboutNav.hidden = item !== "about";
    if (item === "about") target.scrollTop = 0;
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

