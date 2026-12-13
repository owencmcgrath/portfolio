// scripts/home-post-links.js — section 4 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// Post links: hover/focus prefetch, click opens preview.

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

