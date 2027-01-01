// scripts/home-month-list.js — section 5 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// Month list rendering + slide transitions + wheel/touch/keyboard paging.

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
  if (e.deltaY > 20) {
    goToMonth("down");
    switchAboutGroup(1);
  } else if (e.deltaY < -20) {
    goToMonth("up");
    switchAboutGroup(-1);
  }
}

window.addEventListener("wheel", handleWheel, { passive: true });

// Keyboard month switching (#11): ArrowUp/ArrowDown page months like the
// wheel, but only from non-interactive focus — never hijack arrows while
// typing, on a link/button (pill tabs have their own arrow handling), or
// inside an open preview (goToMonth also re-checks preview/hidden state).
window.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (previewOpen || (writingView.hidden && aboutView.hidden)) return;
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (target.closest("a,button,input,textarea,select,[contenteditable]")) return;
  e.preventDefault();
  goToMonth(e.key === "ArrowDown" ? "down" : "up");
  switchAboutGroup(e.key === "ArrowDown" ? 1 : -1);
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
  if (previewOpen || (writingView.hidden && aboutView.hidden)) return;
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
  switchAboutGroup(e.key === "ArrowDown" ? 1 : -1);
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
      aboutNav.contains(e.target) ||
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
    if (previewOpen || monthNav.contains(e.target) || aboutNav.contains(e.target) || previewDock.contains(e.target)) return;
    // The About tab is the one long, natively scrolling panel.
    if (!aboutView.hidden && aboutView.contains(e.target)) return;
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
      switchAboutGroup(1);
    } else if (dy < -40) {
      goToMonth("up");
      switchAboutGroup(-1);
    }
  },
  { passive: true },
);

