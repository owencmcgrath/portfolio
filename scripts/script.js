const nav = document.getElementById("pill-nav");
const pillBg = nav.querySelector(".pill-bg");
const aboutView = document.getElementById("about-view");
const writingView = document.getElementById("writing-view");
const writingContent = document.getElementById("writing-content");
const monthNav = document.getElementById("month-nav");
const monthNavList = document.getElementById("month-nav-list");
const previewOverlay = document.getElementById("preview-overlay");
const previewBody = document.getElementById("preview-body");
const previewRed = document.getElementById("preview-red");
const previewYellow = document.getElementById("preview-yellow");
const previewGreen = document.getElementById("preview-green");

let months = [];

function monthLabelFromFolder(folderName) {
  const [year, month] = folderName.split("-");
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleString("en-US", {
    month: "long",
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

  monthsData.sort((a, b) => b.folder.localeCompare(a.folder));

  return monthsData;
}

async function fetchPostBody(entry) {
  const res = await fetch(`content/${entry.folder}/${entry.filename}`);
  if (!res.ok) {
    return "<p>Couldn't load this post.</p>";
  }
  const text = await res.text();
  return stripLeadingComment(text);
}

let monthIndex = 0;
const sidebarMonthCount = 6;

function buildMonthNav() {
  const items = months
    .slice(0, sidebarMonthCount)
    .map((month, i) => {
      const active = i === monthIndex ? "active" : "";
      return `<li><a href="#" data-month-index="${i}" class="${active}">${month.label}</a></li>`;
    })
    .join("");
  monthNavList.innerHTML = items;
}

function updateMonthNavActive() {
  monthNavList.querySelectorAll("a").forEach((link) => {
    const idx = parseInt(link.dataset.monthIndex, 10);
    link.classList.toggle("active", idx === monthIndex);
  });
}

monthNav.addEventListener("click", (e) => {
  e.preventDefault();
  const link = e.target.closest("a");
  if (!link) return;
  const targetIndex = parseInt(link.dataset.monthIndex, 10);
  if (targetIndex === monthIndex || transitioning) return;
  const direction = targetIndex > monthIndex ? "down" : "up";
  transitionToMonth(targetIndex, direction);
});

let currentPreviewEntries = [];
let previewOpen = false;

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

async function openPreview(entry) {
  removePreviewAudioPlayer();
  previewBody.innerHTML = `<h1>${entry.title}</h1><p class="excerpt">Loading…</p>`;
  previewGreen.dataset.href = `writings/${entry.folder}/${entry.filename}`;
  previewOverlay.classList.add("open");
  previewOpen = true;

  const html = await fetchPostBody(entry);
  if (!previewOpen) return;

  previewBody.innerHTML = `<h1>${entry.title}</h1>${html}`;
  runScriptsIn(previewBody);

  const audioEl = await setupPreviewAudioPlayer(entry);
  initKaraoke(previewBody, entry.folder, entry.filename, audioEl, updateAudioPlayerProgress, ".");
}

// The preview overlay renders raw content fragments that never pass
// through build.js, so no .audio-player markup exists there. If a voiceover
// mp3 exists for this post, build the player client-side and relocate it
// into .preview-card (absolutely positioned there; leaving it inside the
// scrolling .preview-body would let it scroll away and get clipped).
// Returns the player's <audio> element, or null if there is no voiceover.
async function setupPreviewAudioPlayer(entry) {
  const base = entry.filename.replace(/\.[^.]+$/, "");
  let res;
  try {
    res = await fetch(`content/${entry.folder}/${base}.mp3`, { method: "HEAD" });
  } catch {
    return null;
  }
  if (!res.ok) return null;

  previewBody.insertAdjacentHTML("beforeend", buildAudioPlayerMarkup("", `content/${entry.folder}/${base}.mp3`));

  const player = previewBody.querySelector(".audio-player");
  const audioEl = player.querySelector("audio");
  wireAudioPlayerButton(audioEl);

  const card = player.closest(".preview-card");
  if (card) card.appendChild(player);
  return audioEl;
}

// Pause and discard any preview-injected player (it lives in .preview-card,
// outside previewBody, so innerHTML resets alone won't remove it).
function removePreviewAudioPlayer() {
  const card = previewBody.closest(".preview-card");
  if (!card) return;
  const player = card.querySelector(".preview-card > .audio-player");
  if (!player) return;
  const audio = player.querySelector("audio");
  if (audio) audio.pause();
  player.remove();
}

function closePreview() {
  removePreviewAudioPlayer();
  previewOverlay.classList.remove("open");
  previewOpen = false;
  window.scrollTo(0, 1);
  requestAnimationFrame(() => window.scrollTo(0, 0));
}

previewRed.addEventListener("click", closePreview);
previewYellow.addEventListener("click", closePreview);
previewGreen.addEventListener("click", () => {
  const href = previewGreen.dataset.href;
  if (href) window.location.href = href;
});
previewOverlay.addEventListener("click", (e) => {
  if (e.target === previewOverlay) closePreview();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && previewOpen) closePreview();
});

writingContent.addEventListener("click", (e) => {
  const link = e.target.closest(".post-link");
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
  e.preventDefault();
  const idx = parseInt(link.dataset.entryIndex, 10);
  const entry = months[monthIndex].entries[idx];
  if (entry) openPreview(entry);
});

function buildMonthHtml() {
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
function transitionToMonth(newIndex, direction) {
  if (transitioning || newIndex === monthIndex) return;
  transitioning = true;

  const outClass = direction === "down" ? "slide-out-up" : "slide-out-down";
  const inClass = direction === "down" ? "slide-in-up" : "slide-in-down";

  writingContent.classList.remove("slide-in-up", "slide-in-down");
  writingContent.classList.add(outClass);

  writingContent.addEventListener(
    "animationend",
    function onOut() {
      writingContent.removeEventListener("animationend", onOut);
      monthIndex = newIndex;
      writingContent.innerHTML = buildMonthHtml();
      writingContent.classList.remove(outClass);
      writingContent.classList.add(inClass);
      updateMonthNavActive();

      writingContent.addEventListener(
        "animationend",
        function onIn() {
          writingContent.removeEventListener("animationend", onIn);
          writingContent.classList.remove(inClass);
          transitioning = false;
        },
        { once: true },
      );
    },
    { once: true },
  );
}

let scrollLocked = false;
function goToMonth(direction) {
  if (writingView.hidden || scrollLocked || transitioning) return;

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
  if (previewOpen) return;
  if (e.deltaY > 20) goToMonth("down");
  else if (e.deltaY < -20) goToMonth("up");
}

window.addEventListener("wheel", handleWheel, { passive: true });
let touchStartX = null;
let touchStartY = null;
window.addEventListener(
  "touchstart",
  (e) => {
    if (previewOpen || e.touches.length !== 1) {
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
    if (previewOpen) return; // let preview-body scroll natively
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

function movePill(link) {
  pillBg.style.width = link.offsetWidth + "px";
  pillBg.style.transform = "translateX(" + (link.offsetLeft - 6) + "px)";
}

function showView(item) {
  const target = item === "writing" ? writingView : aboutView;
  const other = item === "writing" ? aboutView : writingView;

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
  activatePill(link);
});

// --- pill drag (iOS-style) ---
const RUBBER = 0.15;
const DRAG_THRESHOLD = 8;
const MAX_OVERSHOOT = 10;
let dragState = null;
let suppressClick = false;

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
  };
});

nav.addEventListener("pointermove", (e) => {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const dx = e.clientX - dragState.startX;
  if (!dragState.dragging) {
    if (Math.abs(dx) < DRAG_THRESHOLD) return;
    dragState.dragging = true;
    nav.classList.add("dragging");
    pillBg.style.transition = "none";
    try {
      nav.setPointerCapture(e.pointerId);
    } catch {}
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
  dragState = null;
  if (!wasDragging) return;
  suppressClick = true;
  nav.classList.remove("dragging");
  pillBg.style.transition = "";

  const active = nav.querySelector("a.active");
  if (cancel) {
    movePill(active);
    return;
  }

  const pillCenter = x + pillBg.offsetWidth / 2;
  let best = null;
  let bestDist = Infinity;
  nav.querySelectorAll("a").forEach((a) => {
    const dist = Math.abs(a.offsetLeft + a.offsetWidth / 2 - pillCenter);
    if (dist < bestDist) {
      bestDist = dist;
      best = a;
    }
  });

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

months = loadWritings();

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

window.addEventListener("load", () => {
  pillBg.style.transition = "none";
  movePill(nav.querySelector("a.active"));
  requestAnimationFrame(() => {
    pillBg.style.transition = "";
  });
});
