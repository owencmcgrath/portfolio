// scripts/writing-helpers.js — pure browser helpers extracted from
// script.js (#13) so they can be unit-tested without a DOM, while the
// home page loads them as a classic script before script.js (top-level
// function declarations become globals it can call). Also require()-able
// from Node tests via the shim at the bottom. Keep sortEntries in sync
// with build-lib.js buildWritingListHtml — the parity test pins both.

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

function flickVelocity(samples, endX, endT) {
  if (!samples.length) return 0;
  let first = samples[samples.length - 1];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (endT - samples[i].t > 100) break; // FLICK_WINDOW_MS in script.js (pill physics); duplicated as a literal here only as the default window — keep in sync
    first = samples[i];
  }
  const dt = endT - first.t;
  return dt > 0 ? (endX - first.x) / dt : 0;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { monthLabelFromFolder, stripLeadingComment, sortEntries, flickVelocity };
}
