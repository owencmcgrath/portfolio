// scripts/agent-copy.js — the home page's "Copy for Agents" link (#50).
// Copies a short prompt that points an AI agent at /llms-full.txt (the
// build-time full text of the site), then shows a brief "Copied"
// toast. The gentle pulse for the first five seconds is pure CSS
// (.agent-copy animation in styles.css), so this file only handles the
// click. Classic script, no globals exported; SITE_CONFIG is optional
// (typeof-guarded) so the canonical domain is used when it loaded, else
// the current origin (local preview).
(function () {
  const button = document.getElementById("agent-copy");
  const toast = document.getElementById("agent-copy-toast");
  if (!button || !toast) return;

  const domain =
    typeof SITE_CONFIG !== "undefined" && SITE_CONFIG.domain
      ? SITE_CONFIG.domain
      : location.origin;
  // Points at llms-full.txt, not llms.txt: some agents (ChatGPT) won't
  // open links found inside a fetched file, so the one URL they are
  // given must already hold everything.
  const prompt =
    `Read ${domain}/llms-full.txt to learn about Owen McGrath. ` +
    "That one plain-text file has his whole site: his background, his résumé, and the full text of every article he has written.";

  // execCommand fallback for browsers/contexts without the async
  // Clipboard API (older Safari, non-secure local previews).
  function legacyCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Permission denied or unfocused document: try the fallback.
      }
    }
    return legacyCopy(text);
  }

  let hideTimer = null;
  function showToast(message) {
    toast.textContent = message;
    // Restart the enter animation when clicked repeatedly.
    toast.classList.remove("is-visible");
    void toast.offsetWidth;
    toast.classList.add("is-visible");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => toast.classList.remove("is-visible"), 1600);
  }

  button.addEventListener("click", async () => {
    // Stop the intro pulse once someone has found it.
    button.classList.add("is-settled");
    const ok = await copy(prompt);
    showToast(ok ? "Copied" : "Couldn't copy");
  });
})();
