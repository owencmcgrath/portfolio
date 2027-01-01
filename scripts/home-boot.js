// scripts/home-boot.js — section 7 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// Boot: load data, restore dock tabs, ?openPost= deep link, pill placement.

// --- 7. boot: load data, restore dock tabs, ?openPost= deep link ---

months = loadWritings();
buildAboutIndexes();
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
    homeView.hidden = true;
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
