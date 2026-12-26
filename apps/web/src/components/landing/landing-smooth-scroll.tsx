"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { cancelFrame, frame } from "motion/react";

function preventLandingScroll(node: Element) {
  return Boolean(
    document.querySelector("dialog[open]") ||
    node.closest("dialog, [data-lenis-prevent], .code-editor, .match-body, #mobile-nav"),
  );
}

function isSingularityBlockingScroll(): boolean {
  const state = document.documentElement.dataset.singularity;
  return state === "active" || state === "playing";
}

function getHeaderOffset(): number {
  const header = document.querySelector("header");
  if (!header) return 80;
  return Math.ceil(header.getBoundingClientRect().height);
}

/**
 * Landing-page-only Lenis smooth scrolling.
 * - Shares Motion's unified frame scheduler (no conflicting rAF loop).
 * - Pauses automatically while Singularity is active/playing and resumes cleanly on reveal/dismissal.
 * - Preserves native mobile touch scrolling (`syncTouch: false`), keyboard scrolling,
 *   open native `<dialog>` scrolling, and `prefers-reduced-motion: reduce`.
 */
export function LandingSmoothScroll() {
  useEffect(() => {
    const motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | null = null;
    let observer: MutationObserver | null = null;
    let rafCallback: ((data: { timestamp: number }) => void) | null = null;

    const handleAnchorClick = (event: MouseEvent) => {
      if (
        !lenis ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const targetEl = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!targetEl) return;

      const rawHref = targetEl.getAttribute("href");
      if (!rawHref) return;

      const hash = rawHref.startsWith("#")
        ? rawHref.slice(1)
        : rawHref.startsWith("/#")
          ? rawHref.slice(2)
          : "";

      if (!hash) return;

      if (hash === "top") {
        event.preventDefault();
        lenis.scrollTo(0, { duration: 0.6 });
        try {
          window.history.pushState(null, "", "#top");
        } catch {
          // Ignore restricted history API errors.
        }
        return;
      }

      const destination = document.getElementById(hash);
      if (!destination) return;

      event.preventDefault();
      const offset = hash === "main" ? 0 : -getHeaderOffset();
      lenis.scrollTo(destination, {
        offset,
        duration: 0.6,
      });

      try {
        window.history.pushState(null, "", `#${hash}`);
      } catch {
        // Ignore restricted history API errors.
      }

      if (hash === "main") {
        destination.setAttribute("tabindex", "-1");
        destination.focus({ preventScroll: true });
      }
    };

    const syncScrollLock = () => {
      if (!lenis) return;
      if (isSingularityBlockingScroll()) {
        lenis.stop();
      } else {
        lenis.start();
      }
    };

    const teardown = () => {
      if (rafCallback) {
        cancelFrame(rafCallback);
        rafCallback = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      document.removeEventListener("click", handleAnchorClick);
      if (lenis) {
        lenis.destroy();
        lenis = null;
      }
    };

    const init = () => {
      if (motionMedia.matches || lenis) return;

      lenis = new Lenis({
        duration: 0.65,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        syncTouch: false,
        autoRaf: false,
        prevent: preventLandingScroll,
        virtualScroll: ({ event, deltaY }) => {
          // Lenis adds wheel deltas to its destination. On reversal, discard
          // the unfinished distance before it applies the new delta.
          if (
            lenis?.isScrolling === "smooth" &&
            !lenis.isStopped &&
            !lenis.isLocked &&
            event instanceof WheelEvent &&
            !event.ctrlKey &&
            !event.defaultPrevented &&
            (lenis.targetScroll - lenis.animatedScroll) * deltaY < 0 &&
            event.target instanceof Element &&
            !preventLandingScroll(event.target)
          ) {
            lenis.reset();
          }
          return true;
        },
      });

      syncScrollLock();

      rafCallback = ({ timestamp }: { timestamp: number }) => {
        lenis?.raf(timestamp);
      };
      frame.update(rafCallback, true);

      observer = new MutationObserver(syncScrollLock);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-singularity"],
      });

      document.addEventListener("click", handleAnchorClick);
    };

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        teardown();
      } else {
        init();
      }
    };

    init();
    motionMedia.addEventListener("change", handleReducedMotionChange);

    return () => {
      motionMedia.removeEventListener("change", handleReducedMotionChange);
      teardown();
    };
  }, []);

  return null;
}
