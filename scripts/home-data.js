// scripts/home-data.js — section 1 of the former scripts/script.js monolith (#14),
// split along its original section banners with NO behaviour change.
// Classic scripts loaded in the order listed in index.html; top-level
// const/let/function bindings are shared across them (the DOM refs and
// section state below keep their original owners/names), and every
// cross-section call happens at event/boot time after all files have
// executed — boot is last, in scripts/home-boot.js. Shared-state
// ownership is documented in AGENTS.md ("scripts/script.js" section).
//
// DOM refs + writing data: loadWritings, fetch cache, same-site link helpers.

const nav = document.getElementById("pill-nav");
const pillBg = nav.querySelector(".pill-bg");
const homeView = document.getElementById("home-view");
const aboutView = document.getElementById("about-view");
const writingView = document.getElementById("writing-view");
const writingContent = document.getElementById("writing-content");
const monthNav = document.getElementById("month-nav");
const monthNavList = document.getElementById("month-nav-list");
const aboutNav = document.getElementById("about-nav");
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

// Pure helpers (monthLabelFromFolder/stripLeadingComment/
// sortEntries/flickVelocity) live in scripts/writing-helpers.js
// (#13), loaded before this file; globals used directly below.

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

