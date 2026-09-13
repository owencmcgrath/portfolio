// scripts/karaoke.js
//
// Wraps words in a container with <span data-start data-end> based on a
// words.json produced by scripts/align-words.py, then highlights the
// current word in sync with an <audio> element's playback position.
//
// Used in two places:
//   1. Full post pages (writings/<folder>/<file>.html)
//   2. The client-side preview overlay (#preview-body in index.html),
//      which renders content/<folder>/<file>.html fragments directly and
//      never passes through build.js.
//
// Matching is fuzzy: HTML word order and Whisper's transcribed word order
// should be nearly identical, but Whisper occasionally skips or relabels a
// word (numbers, footnote markers that aren't read aloud, stumbled words,
// etc). We advance through the whisper word list greedily, looking a few
// words ahead to resync after a mismatch. Any HTML word that can't be
// matched within the lookahead window is left untimed (rendered as plain
// text, no highlight ever applies to it — this is a safe degradation, not
// an error).

function normalizeWord(w) {
  return w.toLowerCase().replace(/[^a-z0-9']/g, "");
}

function wrapWords(container, words) {
  const norm = words.map((w) => normalizeWord(w.word));
  let wi = 0;
  // Wide enough to jump past the narrated title: full post pages wrap only
  // .post-body, so the container starts N words into the transcript, where N
  // is the title's word count (the preview overlay wraps the h1 too, so it
  // starts at index 0 and never needs the full window).
  const LOOKAHEAD = 8;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement.closest("script, style")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });

  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) textNodes.push(node);

  for (const textNode of textNodes) {
    const parts = textNode.textContent.split(/(\s+)/); // preserve whitespace
    const frag = document.createDocumentFragment();

    for (const part of parts) {
      if (!part || /^\s+$/.test(part)) {
        frag.appendChild(document.createTextNode(part));
        continue;
      }

      const target = normalizeWord(part);
      let matchIndex = -1;
      if (target) {
        for (let look = 0; look < LOOKAHEAD && wi + look < norm.length; look++) {
          if (norm[wi + look] === target) {
            matchIndex = wi + look;
            break;
          }
        }
      }

      if (matchIndex === -1) {
        // No match within lookahead window — render as plain, untimed text.
        frag.appendChild(document.createTextNode(part));
        continue;
      }

      wi = matchIndex + 1;
      const span = document.createElement("span");
      span.className = "karaoke-word";
      span.dataset.start = words[matchIndex].start;
      span.dataset.end = words[matchIndex].end;
      span.textContent = part;
      frag.appendChild(span);
    }

    textNode.replaceWith(frag);
  }
}

// Shared audio-player markup builder so the preview overlay (which never
// passes through build.js) can construct the exact same player the build
// step bakes into full post pages.
function buildAudioPlayerMarkup(durationLabel, audioUrl) {
  return `
        <div class="audio-player" data-duration-min="${durationLabel}">
            <button type="button" class="audio-player-btn" aria-label="Play voiceover">
                <span class="audio-player-progress"></span>
                <span class="audio-player-icon"
                    ><svg class="icon-play" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 1.2 L10.5 6 L2.5 10.8 Z" /></svg
                    ><svg class="icon-pause" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><rect x="2" y="1.2" width="3" height="9.6" /><rect x="7" y="1.2" width="3" height="9.6" /></svg
                ></span>
                <span class="audio-player-text"><span class="audio-player-min">${durationLabel}</span><span class="audio-player-left">left</span></span>
            </button>
            <audio preload="metadata">
                <source src="${audioUrl}">
            </audio>
        </div>`;
}

// Single shared timeupdate listener. If a progress-fill callback is
// provided, it is invoked on every tick alongside the highlight logic, so
// only ONE timeupdate listener is ever attached per <audio> element — do
// not attach a second, separate listener for the progress bar.
function attachPlaybackListener(audioEl, container, onProgress) {
  let active = null;

  audioEl.addEventListener("timeupdate", () => {
    const t = audioEl.currentTime;
    const duration = audioEl.duration || 0;

    // Karaoke highlight
    const spans = container.querySelectorAll(".karaoke-word");
    let matched = false;
    for (const span of spans) {
      const start = parseFloat(span.dataset.start);
      const end = parseFloat(span.dataset.end);
      if (t >= start && t < end) {
        if (active && active !== span) active.classList.remove("karaoke-active");
        span.classList.add("karaoke-active");
        active = span;
        matched = true;
        break;
      }
    }
    if (!matched && active) {
      active.classList.remove("karaoke-active");
      active = null;
    }

    // Progress-fill + live remaining-time callback (skipped on ended so the
    // "N min left" update can't land after the ended handler restores the
    // duration label)
    if (!audioEl.ended && typeof onProgress === "function" && duration > 0) {
      onProgress(t / duration, t, duration);
    }
  });
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// Live remaining time, whole minutes only (user decision) — the "left" part
// is a separate sliding <span> added by CSS while playing.
function formatRemaining(duration, currentTime) {
  const remaining = Math.max(1, Math.ceil((duration - currentTime) / 60));
  return `${remaining} min`;
}

function wireAudioPlayerButton(audioEl) {
  const wrapper = audioEl.closest(".audio-player");
  const btn = wrapper.querySelector(".audio-player-btn");
  const minSpan = wrapper.querySelector(".audio-player-min");
  const fallbackLabel = wrapper.dataset.durationMin; // baked-in from build.js, may be empty

  // Client-side fallback if build-time ffprobe duration was unavailable.
  audioEl.addEventListener("loadedmetadata", () => {
    if (!fallbackLabel && audioEl.duration) {
      const minutes = Math.max(1, Math.ceil(audioEl.duration / 60));
      minSpan.textContent = `${minutes} min`;
    }
  });

  // Squash-and-stretch pop on the pill itself whenever playback state
  // changes (play, pause, end). Restartable via reflow between toggles.
  const popPill = () => {
    btn.classList.remove("pill-pop");
    void btn.offsetWidth; // restart the animation
    btn.classList.add("pill-pop");
  };
  btn.addEventListener("animationend", () => btn.classList.remove("pill-pop"));

  btn.addEventListener("click", () => {
    if (audioEl.paused) {
      audioEl.play();
      wrapper.classList.add("is-playing");
      btn.setAttribute("aria-label", "Pause voiceover");
    } else {
      audioEl.pause();
      wrapper.classList.remove("is-playing");
      btn.setAttribute("aria-label", "Play voiceover");
    }
    popPill();
  });

  audioEl.addEventListener("ended", () => {
    wrapper.classList.remove("is-playing");
    btn.setAttribute("aria-label", "Play voiceover");
    minSpan.textContent = fallbackLabel || `${Math.max(1, Math.ceil(audioEl.duration / 60))} min`;
    popPill();
  });
}

// Assumes a single audio player per page (document.querySelector, not
// scoped to an instance) — safe today since each post page and each open
// preview only ever has one player active at a time.
function updateAudioPlayerProgress(fraction, currentTime, duration) {
  const fill = document.querySelector(".audio-player-progress");
  const minSpan = document.querySelector(".audio-player-min");
  if (fill) fill.style.width = `${(fraction * 100).toFixed(3)}%`;
  if (minSpan) minSpan.textContent = formatRemaining(duration, currentTime);
}

// Entry point. Call this after injecting a post's HTML body into the DOM,
// in both build.js-generated pages and the preview overlay.
//
//   container — the DOM element containing the rendered post body
//   folder, file — e.g. "2026-09", "doing-hard-things-is-simple-unfortunately.html"
//   audioEl — the <audio> element for this post, or null/undefined if none
//   onProgress — optional callback(fraction, currentTime, duration), used
//                by the audio player button's progress fill
//   basePath — relative prefix for content/ lookups: "../.." on full post
//              pages (writings/<folder>/<file>.html), "." in the preview
//
// Fails silently (does nothing) if no words.json exists for this post —
// this is the expected, common case for posts without audio.
async function initKaraoke(container, folder, file, audioEl, onProgress, basePath = ".") {
  const base = file.replace(/\.[^.]+$/, "");
  try {
    const res = await fetch(`${basePath}/content/${folder}/${base}.words.json`);
    if (!res.ok) return;
    const words = await res.json();
    wrapWords(container, words);
    if (audioEl) attachPlaybackListener(audioEl, container, onProgress);
  } catch {
    // No audio/timestamps for this post — expected for most posts, no-op.
  }
}
