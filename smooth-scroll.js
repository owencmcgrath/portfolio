document.addEventListener("DOMContentLoaded", () => {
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
