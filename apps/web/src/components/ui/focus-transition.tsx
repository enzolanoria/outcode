"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { animate, type AnimationPlaybackControls } from "motion/react";
import {
  FOCUS_TRANSITION_CONFIG,
  buildFocusKeyframes,
  detectFocusTransitionMode,
  restoreFocusElement,
  shouldTriggerFocusTransition,
} from "@/lib/motion/focus-transition";

let focusAppHydrated = false;

export function markFocusAppHydrated() {
  focusAppHydrated = true;
}

/**
 * Zero-DOM client marker mounted once in `RootLayout` so cross-layout client
 * navigations (e.g. `/` -> `/dashboard` or `/practice/[slug]` -> `/practice`)
 * know the app already hydrated and animate smoothly into Focus, while cold SSR
 * loads render immediately without blank frames or hydration mismatches.
 */
export function FocusHydrationMarker() {
  useEffect(() => {
    markFocusAppHydrated();
  }, []);
  return null;
}

/**
 * Reusable Focus route transition wrapper for changing page content areas.
 * - Keeps persistent headers, navbars, and sidebars stationary outside this boundary.
 * - Triggers strictly on `pathname` changes (never on query params, re-renders, or background refreshes).
 * - Guarantees restoration to full opacity, zero blur, and normal scale across
 *   completion, cancellation, interruption, StrictMode double-invocation, tab hide,
 *   or failure via explicit WAAPI cancellation + a hard safety deadline timer.
 */
export function FocusTransition({
  children,
  className = "focus-transition",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const committedPathnameRef = useRef<string | null>(null);
  const activeAnimationRef = useRef<AnimationPlaybackControls | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const cleanupActive = () => {
      if (safetyTimerRef.current !== null) {
        window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
      const running = activeAnimationRef.current;
      activeAnimationRef.current = null;
      if (running) {
        // Use cancel() rather than stop() so Motion never commits mid-flight
        // blurred/dimmed/scaled values back onto element.style.
        try {
          running.cancel();
        } catch {
          try {
            running.stop();
          } catch {
            // Ignore cleanup errors.
          }
        }
      }
      restoreFocusElement(element);
    };

    // Always start from a guaranteed clean slate before deciding whether to animate.
    cleanupActive();

    const previousPathname = committedPathnameRef.current;
    const reducedMotion = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };

    const mode = detectFocusTransitionMode({
      reducedMotion,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      saveData: Boolean(nav.connection?.saveData),
    });

    const shouldAnimate = shouldTriggerFocusTransition({
      pathname,
      previousPathname,
      appAlreadyHydrated: focusAppHydrated,
      mode,
      singularityState: document.documentElement.dataset.singularity,
    });

    focusAppHydrated = true;

    if (!shouldAnimate || mode === "none") {
      committedPathnameRef.current = pathname;
      restoreFocusElement(element);
      return;
    }

    // Defer committing `committedPathnameRef` to the first animation frame so React
    // StrictMode's synchronous unmount/remount cycle still replays the transition cleanly,
    // while settled re-renders and query-param updates on the same pathname never replay.
    const commitRafId = window.requestAnimationFrame(() => {
      committedPathnameRef.current = pathname;
    });

    let settled = false;
    const finishAndRestore = () => {
      if (settled) return;
      settled = true;
      committedPathnameRef.current = pathname;
      cleanupActive();
    };

    const handleVisibility = () => {
      if (document.hidden) {
        finishAndRestore();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    element.style.willChange =
      mode === "full" ? "opacity, transform, filter" : "opacity, transform";

    try {
      const controls = animate(element, buildFocusKeyframes(mode), {
        duration:
          mode === "full"
            ? FOCUS_TRANSITION_CONFIG.durationSec
            : FOCUS_TRANSITION_CONFIG.liteDurationSec,
        ease: FOCUS_TRANSITION_CONFIG.ease,
        onComplete: finishAndRestore,
        onStop: () => {
          if (!settled) {
            settled = true;
            restoreFocusElement(element);
          }
        },
      });

      activeAnimationRef.current = controls;

      // Hard failsafe guarantees full restoration even if WAAPI stalls or is interrupted.
      safetyTimerRef.current = window.setTimeout(
        finishAndRestore,
        FOCUS_TRANSITION_CONFIG.safetyDeadlineMs,
      );

      void controls.finished.then(finishAndRestore, finishAndRestore);
    } catch {
      finishAndRestore();
    }

    return () => {
      window.cancelAnimationFrame(commitRafId);
      document.removeEventListener("visibilitychange", handleVisibility);
      settled = true;
      cleanupActive();
    };
  }, [pathname]);

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}
