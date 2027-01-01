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

// Runtime-built jump table for multi-role pages: numbered rows
// (01., 02., …) with the role dates on the right. The dates live here,
// so .has-index (CSS) hides the per-role .cv-meta lines under the
// titles. Single-role pages (Pattern, Certifications) keep their dates.
// Not in the ABOUT:START source block, so llms-full.txt keeps the
// per-role dates for agents.
function buildAboutIndexes() {
  aboutView.querySelectorAll(".cv-group").forEach((group, gi) => {
    const roles = group.querySelectorAll(".cv-role");
    if (roles.length < 2) return;
    group.classList.add("has-index");
    const nav = document.createElement("nav");
    nav.className = "cv-index";
    nav.setAttribute("aria-label", "Roles on this page");
    const ul = document.createElement("ul");
    roles.forEach((role, i) => {
      const id = `about-role-${gi}-${i}`;
      role.id = id;
      const title = role.querySelector("h3")?.textContent.trim() || "Role";
      const meta = role.querySelector(".cv-meta");
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#${id}`;
      const num = document.createElement("span");
      num.className = "cv-num";
      num.textContent = `${String(i + 1).padStart(2, "0")}.`;
      const label = document.createElement("span");
      label.className = "cv-title";
      label.textContent = title;
      const date = document.createElement("span");
      date.className = "cv-date";
      date.textContent = meta ? meta.textContent.trim() : "";
      a.append(num, label, date);
      a.addEventListener("click", (e) => {
        e.preventDefault();
        role.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      li.appendChild(a);
      ul.appendChild(li);
    });
    nav.appendChild(ul);
    const h2 = group.querySelector("h2");
    group.insertBefore(nav, h2?.nextSibling ?? null);
  });
}

function showAboutGroup(index) {
  const groups = aboutView.querySelectorAll(".cv-group");
  if (!groups[index]) return;
  resetAboutPaging();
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

// --- About paging, mirroring the month list: wheel/touch/ArrowUp-Down
// switch pages with the same slide keyframes. Boundary-aware: a page
// taller than the panel (FNBO) scrolls its content first and pages
// only at the scrolled edge; short pages page on any gesture, exactly
// like Writing's months (which always fit). ---
let aboutPaging = false;
let aboutPagingTimer = null;

function resetAboutPaging() {
  if (aboutPagingTimer) {
    clearTimeout(aboutPagingTimer);
    aboutPagingTimer = null;
  }
  aboutPaging = false;
  aboutView
    .querySelectorAll(".cv-group")
    .forEach((group) =>
      group.classList.remove(
        "cv-out-up",
        "cv-out-down",
        "cv-in-up",
        "cv-in-down",
      ),
    );
}

function switchAboutGroup(dir) {
  if (aboutPaging || aboutView.hidden) return;
  const groups = aboutView.querySelectorAll(".cv-group");
  let current = -1;
  groups.forEach((group, i) => {
    if (!group.hidden) current = i;
  });
  const next = current + dir;
  if (current === -1 || next < 0 || next >= groups.length) return;
  // Only page when the panel is scrolled to the edge being pushed past.
  if (dir > 0 && aboutView.scrollTop + aboutView.clientHeight < aboutView.scrollHeight - 1) return;
  if (dir < 0 && aboutView.scrollTop > 0) return;
  aboutPaging = true;
  const out = groups[current];
  out.classList.add(dir > 0 ? "cv-out-up" : "cv-out-down");
  aboutPagingTimer = setTimeout(() => {
    out.classList.remove("cv-out-up", "cv-out-down");
    showAboutGroup(next); // also resets aboutPaging/timer for the swap
    aboutPaging = true;
    const inn = groups[next];
    inn.classList.remove("view-fade");
    void inn.offsetWidth;
    inn.classList.add(dir > 0 ? "cv-in-up" : "cv-in-down");
    aboutPagingTimer = setTimeout(() => {
      inn.classList.remove("cv-in-up", "cv-in-down");
      aboutPagingTimer = null;
      aboutPaging = false;
    }, 450);
  }, 250);
}

