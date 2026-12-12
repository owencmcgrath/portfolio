// scripts/smooth-scroll.js — RUNTIME script for standalone post pages
// (loaded by post-template.html), NOT a build script. Sets up Lenis
// smooth scrolling driven by GSAP's ticker, routes in-page anchors
// through Lenis, and forces off-site links into new tabs. All three
// libraries (gsap, ScrollTrigger, Lenis) are CDN globals, typeof-guarded
// below. See AGENTS.md.

document.addEventListener("DOMContentLoaded", () => {
    // Every off-site link opens a new tab. Runs before the
    // reduced-motion/library bail-outs below so it always applies;
    // same-site links and in-page anchors (footnotes) are exempt. The
    // apex/www pair both count as this site (the canonical domain is
    // www… — see DOMAIN in build.js) whichever host served the page,
    // so the ← Back link and absolute own-domain cross-links between
    // posts stay same-tab. Mirrors isSameSiteLink in script.js (home).
    const OWN_HOSTS = new Set(["owencmcgrath.com", "www.owencmcgrath.com"]);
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

    if (
        typeof gsap === "undefined" ||
        typeof ScrollTrigger === "undefined" ||
        typeof Lenis === "undefined"
    ) {
        return;
    }

    const container = document.querySelector(".post-body");
    if (!container) {
        return;
    }

    gsap.registerPlugin(ScrollTrigger);

    // Lenis animates the native scroll position itself; the native
    // `scroll-behavior: smooth` in blogs.css would double-smooth it.
    // Reduced-motion users never reach this (returned above).
    document.documentElement.style.scrollBehavior = "auto";

    const lenis = new Lenis({ lerp: 0.1 });

    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((time) => {
        lenis.raf(time * 1000);
    });
    gsap.ticker.lagSmoothing(0);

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

const gateTestBroken = ;
