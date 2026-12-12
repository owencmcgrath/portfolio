// scripts/narration.js — narration-toggle UI (both contexts).
// Loaded deferred on the home page (preview-overlay button in
// index.html) and on standalone post pages (post-template.html);
// appearance lives in styles/narration.css.
//
// Clicking flips the round button between its play (idle/paused,
// aria-pressed=false) and waveform (playing, aria-pressed=true)
// faces — CSS swaps the waveform for a pause glyph on hover — and
// emits a bubbling `narration:toggle` CustomEvent ({ state, pressed,
// articleKey }) on the button. The playback engine below subscribes
// to that event and drives one shared <audio> element over the MP3s
// generated at build time by scripts/build-narration.js (Speechify
// API; the key never reaches the browser). While playing, the
// waveform bars are driven by a WebAudio analyser on the actual
// audio signal. The engine also emits a bubbling `narration:state`
// event ({ state, articleKey, currentTime }) on every state change
// — play, pause, natural end/error, programmatic stop — so
// scripts/script.js can keep per-preview-session playback state
// (and the dock-tab speaker icon) in sync without polling.
// scripts/script.js drives the stoplight semantics through
// typeof-guarded globals (like Lenis): resetNarrationUI() stops
// outright to idle, pauseNarration() pauses keeping the position
// (green stoplight), and restoreNarration(button, time) re-shows
// that button paused at a saved time without playing. A preview
// minimized to the dock keeps playing untouched; a newly opened
// different article still starts idle via resetNarrationUI().

const NARRATION_LABELS = {
    idle: "Listen to article",
    playing: "Pause narration",
    paused: "Resume narration",
};

function setNarrationState(button, state) {
    const label = NARRATION_LABELS[state];
    button.dataset.state = state;
    button.setAttribute("aria-pressed", String(state === "playing"));
    button.setAttribute("aria-label", label);
    button.title = label;
}

function initNarrationButton(button) {
    if (button.dataset.narrationInit) return;
    button.dataset.narrationInit = "true";
    setNarrationState(button, "idle");
    button.addEventListener("click", () => {
        const playing = button.getAttribute("aria-pressed") === "true";
        const next = playing ? "paused" : "playing";
        setNarrationState(button, next);
        button.dispatchEvent(
            new CustomEvent("narration:toggle", {
                bubbles: true,
                detail: {
                    state: next,
                    pressed: next === "playing",
                    articleKey: button.dataset.articleKey || null,
                },
            }),
        );
    });
}

function initNarrationButtons() {
    document
        .querySelectorAll("[data-narration-toggle]")
        .forEach(initNarrationButton);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNarrationButtons);
} else {
    initNarrationButtons();
}

// --- playback engine: one shared <audio> for the single narration ---
// Sources are same-origin MP3s generated at build time next to the
// article fragments (content/<folder>/<slug>.narration.mp3), so the
// pages' CSP (default-src 'self') already allows them. The expected
// src is stamped on the button itself: preview by script.js
// (data-narration-src), standalone pages by build.js from
// post-template.html. Fallback derives it from data-article-key.

let narrationAudio = null;
let narrationSrc = null;
let narrationButton = null;
// The articleKey narrationSrc belongs to, captured when playback
// starts. script.js re-stamps the shared preview button with the
// next article's key before showing it, so the button's dataset
// cannot be trusted to say which article a state event refers to.
let narrationKey = null;

function narrationSrcFor(button) {
    if (button.dataset.narrationSrc) return button.dataset.narrationSrc;
    const key = button.dataset.articleKey;
    if (!key) return null;
    const [folder, file] = key.split("/");
    return `content/${folder}/${file.replace(/\.[^.]+$/, "")}.narration.mp3`;
}

// Halt playback and rewind to zero, without emitting. Callers
// decide whether the halt is a state change worth broadcasting:
// stopNarration only reports a halt that interrupted playback
// (see below), while a natural end/error always reports idle.
function haltNarration() {
    stopNarrationWaveform();
    if (narrationAudio) {
        narrationAudio.pause();
        narrationAudio.currentTime = 0;
    }
    if (narrationButton) setNarrationState(narrationButton, "idle");
    narrationButton = null;
}

function emitNarrationState(state, currentTime) {
    const target =
        narrationButton ||
        document.querySelector("[data-narration-toggle]") ||
        document;
    target.dispatchEvent(
        new CustomEvent("narration:state", {
            bubbles: true,
            detail: {
                state,
                articleKey: narrationKey,
                // Explicitly supplied when the element's own
                // currentTime does not reflect the reported place
                // yet (a seek queued on loadedmetadata).
                currentTime:
                    currentTime ??
                    (narrationAudio ? narrationAudio.currentTime : 0),
            },
        }),
    );
}

function stopNarration() {
    // A halt that interrupted playback (e.g. resetNarrationUI when
    // another preview is shown) must clear that article's saved
    // state. A halt while merely paused-at-a-place must NOT emit:
    // the paused session keeps its place in script.js even though
    // the shared element is rewound here, and resuming it later
    // re-seeks via restoreNarration().
    const wasPlaying = Boolean(narrationAudio && !narrationAudio.paused);
    haltNarration();
    if (wasPlaying) emitNarrationState("idle");
}

function finishNarration() {
    haltNarration();
    emitNarrationState("idle");
}

function ensureNarrationAudio() {
    if (narrationAudio) return narrationAudio;
    narrationAudio = new Audio();
    narrationAudio.preload = "auto";
    narrationAudio.addEventListener("ended", finishNarration);
    narrationAudio.addEventListener("error", finishNarration);
    return narrationAudio;
}

// Waveform bars driven by the actual audio signal (WebAudio
// analyser), falling back to the CSS bounce when unavailable. The
// .wave-live class disables the CSS animation so inline transforms
// from the analyser are not overridden by it.
let narrationAudioCtx = null;
let narrationAnalyser = null;
let narrationWaveRaf = null;
let narrationWaveButton = null;

function stopNarrationWaveform() {
    if (narrationWaveRaf !== null) cancelAnimationFrame(narrationWaveRaf);
    narrationWaveRaf = null;
    if (narrationWaveButton) {
        narrationWaveButton.classList.remove("wave-live");
        narrationWaveButton
            .querySelectorAll(".narration-waveform i")
            .forEach((bar) => {
                bar.style.transform = "";
            });
        narrationWaveButton = null;
    }
}

function startNarrationWaveform(button) {
    if (typeof AudioContext === "undefined" || !narrationAudio) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bars = button.querySelectorAll(".narration-waveform i");
    if (!bars.length) return;
    try {
        if (!narrationAudioCtx) {
            narrationAudioCtx = new AudioContext();
            narrationAnalyser = narrationAudioCtx.createAnalyser();
            narrationAnalyser.fftSize = 256;
            const source =
                narrationAudioCtx.createMediaElementSource(narrationAudio);
            source.connect(narrationAnalyser);
            narrationAnalyser.connect(narrationAudioCtx.destination);
        }
        if (narrationAudioCtx.state === "suspended") {
            narrationAudioCtx.resume().catch(() => {});
        }
    } catch {
        return;
    }
    stopNarrationWaveform();
    narrationWaveButton = button;
    button.classList.add("wave-live");
    const data = new Uint8Array(narrationAnalyser.frequencyBinCount);
    const bands = [
        [1, 4],
        [4, 8],
        [8, 16],
        [16, 32],
        [32, 64],
    ];
    const tick = () => {
        if (
            narrationWaveButton !== button ||
            !narrationAudio ||
            narrationAudio.paused
        ) {
            stopNarrationWaveform();
            return;
        }
        narrationAnalyser.getByteFrequencyData(data);
        bars.forEach((bar, i) => {
            const [start, end] = bands[i];
            let sum = 0;
            for (let j = start; j < end; j++) sum += data[j];
            const level = sum / ((end - start) * 255);
            bar.style.transform = `scaleY(${(0.35 + 0.65 * level).toFixed(3)})`;
        });
        narrationWaveRaf = requestAnimationFrame(tick);
    };
    narrationWaveRaf = requestAnimationFrame(tick);
}

document.addEventListener("narration:toggle", (event) => {
    const button = event.target;
    const src = narrationSrcFor(button);
    if (!src) return;
    const audio = ensureNarrationAudio();
    if (event.detail.pressed) {
        if (narrationSrc !== src) {
            audio.src = src;
            narrationSrc = src;
            audio.currentTime = 0;
        }
        narrationButton = button;
        narrationKey = button.dataset.articleKey || null;
        emitNarrationState("playing");
        // A missing/unplayable MP3 (e.g. not generated yet) falls back
        // to the idle play face instead of a stuck waveform.
        audio.play().catch(() => {
            if (narrationButton === button) {
                stopNarration();
                emitNarrationState("idle");
            }
        });
        startNarrationWaveform(button);
    } else {
        audio.pause();
        stopNarrationWaveform();
        emitNarrationState(audio.currentTime > 0 ? "paused" : "idle");
    }
});

window.resetNarrationUI = function resetNarrationUI() {
    stopNarration();
    document
        .querySelectorAll("[data-narration-toggle]")
        .forEach((button) => setNarrationState(button, "idle"));
};

// Pause without rewinding (green stoplight). The button flips to
// its paused face and the emitted narration:state carries the
// current position, which script.js saves on the preview session.
window.pauseNarration = function pauseNarration() {
    stopNarrationWaveform();
    if (narrationAudio) narrationAudio.pause();
    const state =
        narrationAudio && narrationAudio.currentTime > 0 ? "paused" : "idle";
    if (narrationButton) setNarrationState(narrationButton, state);
    emitNarrationState(state);
};

// Show `button` (already stamped with its article's key/src by
// script.js) paused at a saved position, without playing. Used
// when a preview whose narration was paused at a place — by the
// green stoplight, or while minimized — is shown again, possibly
// after other articles' narration moved the shared element on.
window.restoreNarration = function restoreNarration(button, startTime) {
    if (!button) return;
    const src = narrationSrcFor(button);
    if (!src) return;
    const audio = ensureNarrationAudio();
    const key = button.dataset.articleKey || null;
    // Switching away from an article that is still playing stops
    // it and clears its session (stopNarration emits its idle);
    // a merely paused article keeps its saved place untouched.
    if (key !== narrationKey) stopNarration();
    narrationButton = button;
    narrationKey = key;
    if (narrationSrc !== src) {
        audio.src = src;
        narrationSrc = src;
    }
    const time =
        Number.isFinite(startTime) && startTime > 0 ? startTime : 0;
    stopNarrationWaveform();
    if (time > 0) {
        if (audio.readyState >= 1) {
            audio.currentTime = time;
        } else {
            // Seeking before metadata loads is unreliable; apply
            // the seek as soon as the new source is ready.
            const seek = () => {
                audio.currentTime = time;
                audio.removeEventListener("loadedmetadata", seek);
            };
            audio.addEventListener("loadedmetadata", seek);
        }
    }
    setNarrationState(button, time > 0 ? "paused" : "idle");
    emitNarrationState(time > 0 ? "paused" : "idle", time);
};
