// scripts/smooth-scroll.js — RUNTIME script for standalone post pages
// (loaded by post-template.html), NOT a build script. Sets up Lenis
// smooth scrolling driven by a plain rAF loop (the same pattern the
// home-page preview uses in script.js — no GSAP/ScrollTrigger needed),
// routes in-page anchors through Lenis, and forces off-site links into
// new tabs. Lenis is a CDN global, typeof-guarded below. See AGENTS.md.

document.addEventListener("DOMContentLoaded", () => {
    // Every off-site link opens a new tab. Runs before the
    // reduced-motion/library bail-outs below so it always applies;
    // same-site links and in-page anchors (footnotes) are exempt. The
    // apex/www pair both count as this site (the canonical domain is
    // www… — see DOMAIN in build.js) whichever host served the page,
    // so the ← Back link and absolute own-domain cross-links between
    // posts stay same-tab. Mirrors isSameSiteLink in script.js (home).
    // Apex + www pair derived from the single-source domain (#12).
    const OWN_HOSTS = (() => {
        try {
            const host = new URL(SITE_CONFIG.domain).hostname;
            return new Set([host, host.replace(/^www\./, "")]);
        } catch {
            return new Set([location.hostname]);
        }
    })();
    const isSameSiteLink = (link) => {
        try {
            const url = new URL(link.href);
            return (
                url.origin === location.origin || OWN_HOSTS.has(url.hostname)
            );
        } catch {
            return false;
        }
    };
    document
        .querySelectorAll('a[href]:not([href^="#"])')
        .forEach((link) => {
            if (isSameSiteLink(link)) return;
            link.target = "_blank";
            link.rel = "noopener";
        });

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
    }

    if (typeof Lenis === "undefined") {
        return;
    }

    const container = document.querySelector(".post-body");
    if (!container) {
        return;
    }

    // Lenis animates the native scroll position itself; the native
    // `scroll-behavior: smooth` in blogs.css would double-smooth it.
    // Reduced-motion users never reach this (returned above).
    document.documentElement.style.scrollBehavior = "auto";

    const lenis = new Lenis({ lerp: 0.1 });

    // Plain rAF loop, mirroring rafPreviewLenis in script.js (home
    // previews). Lenis expects the rAF timestamp in milliseconds,
    // which is what rAF passes directly — no *1000 conversion needed
    // (that was GSAP ticker's seconds-based time).
    function raf(time) {
        lenis.raf(time);
        requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);

    document.querySelectorAll('a[href^="#"]').forEach((link) => {
        link.addEventListener("click", (event) => {
            const hash = link.getAttribute("href");
            if (!hash || hash.length < 2) {
                return;
            }
            const target = document.getElementById(hash.slice(1));
            if (!target) {
                return;
            }
            event.preventDefault();
            lenis.scrollTo(target);
        });
    });
});
