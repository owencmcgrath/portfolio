// scripts/home-month-nav.js — section 2 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// Month nav: buildMonthNav + left-rail click handler. Also the About
// rail (#about-nav): same rail pattern, one .cv-group page at a time.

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

// --- About nav (left rail on desktop, bottom rail on mobile, like
// month nav): shows one .cv-group page of the About tab at a time.
// The visible group still scrolls inside #about-view when it is taller
// than the panel (Experience); short pages centre via margin-top:auto. ---
let aboutGroupIndex = 0;

function showAboutGroup(index) {
  const groups = aboutView.querySelectorAll(".cv-group");
  if (!groups[index]) return;
  aboutGroupIndex = index;
  groups.forEach((group, i) => {
    group.hidden = i !== index;
  });
  aboutNav.querySelectorAll("button").forEach((button, i) => {
    const isActive = i === index;
    button.classList.toggle("active", isActive);
    if (isActive) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  });
  aboutView.scrollTop = 0;
  const group = groups[index];
  group.classList.remove("view-fade");
  void group.offsetWidth;
  group.classList.add("view-fade");
}

aboutNav.addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  const targetIndex = parseInt(button.dataset.aboutGroup, 10);
  if (targetIndex === aboutGroupIndex) return;
  showAboutGroup(targetIndex);
});

