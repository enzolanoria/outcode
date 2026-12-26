export const FOCUS_TRANSITION_CONFIG = {
  durationSec: 0.32,
  liteDurationSec: 0.26,
  safetyDeadlineMs: 460,
  ease: [0.2, 0.7, 0.2, 1] as const,
  initialOpacity: 0,
  finalOpacity: 1,
  initialBlurPx: 4,
  initialScale: 0.99,
  finalScale: 1,
} as const;

export type FocusTransitionMode = "none" | "lite" | "full";

export type FocusEnvironment = {
  reducedMotion: boolean;
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  saveData?: boolean;
};

/**
 * Routes where Focus must never run:
 * - `/` (landing page owns hero choreography and Lenis)
 * - `/practice/[slug]` (Monaco Editor workbench; ancestor blur/transform interrupts editor popups)
 * - `/matches/[id]` (active competitive matches and synchronized countdowns)
 */
export function isFocusExcludedPathname(pathname: string | null | undefined): boolean {
  if (!pathname || pathname === "/") return true;
  if (pathname.startsWith("/practice/")) return true;
  if (pathname.startsWith("/matches/")) return true;
  return false;
}

/**
 * Selects the Focus transition tier:
 * - `"none"` when `prefers-reduced-motion: reduce` is enabled
 * - `"lite"` on constrained devices (avoids GPU-expensive blur filters while preserving subtle opacity/scale)
 * - `"full"` on capable devices (opacity 0->1, blur 4px->0px, scale 0.99->1 over 320ms)
 */
export function detectFocusTransitionMode(env: FocusEnvironment): FocusTransitionMode {
  if (env.reducedMotion) return "none";
  if (env.saveData) return "lite";
  if (typeof env.hardwareConcurrency === "number" && env.hardwareConcurrency <= 2) return "lite";
  if (typeof env.deviceMemory === "number" && env.deviceMemory <= 2) return "lite";
  return "full";
}

export function shouldTriggerFocusTransition(params: {
  pathname: string | null | undefined;
  previousPathname: string | null;
  appAlreadyHydrated: boolean;
  mode: FocusTransitionMode;
  singularityState?: string;
}): boolean {
  if (params.mode === "none") return false;
  if (isFocusExcludedPathname(params.pathname)) return false;
  // Never compete with an active Singularity refresh reveal.
  if (params.singularityState === "active" || params.singularityState === "playing") {
    return false;
  }
  // Never replay on ordinary re-renders, query-param updates, or background refreshes
  // when the pathname itself has not changed.
  if (params.previousPathname !== null && params.previousPathname === params.pathname) {
    return false;
  }
  // On initial cold SSR load (before any client-side navigation), keep the SSR HTML
  // immediately crisp with zero blank frame or hydration flash.
  if (params.previousPathname === null && !params.appAlreadyHydrated) {
    return false;
  }
  return true;
}

export function buildFocusKeyframes(mode: Exclude<FocusTransitionMode, "none">) {
  const base = {
    opacity: [FOCUS_TRANSITION_CONFIG.initialOpacity, FOCUS_TRANSITION_CONFIG.finalOpacity],
    scale: [FOCUS_TRANSITION_CONFIG.initialScale, FOCUS_TRANSITION_CONFIG.finalScale],
  };

  if (mode === "full") {
    return {
      ...base,
      filter: [`blur(${FOCUS_TRANSITION_CONFIG.initialBlurPx}px)`, "blur(0px)"],
    };
  }

  return base;
}

/**
 * Unconditionally restores a Focus target element to full opacity, zero blur,
 * and normal scale—cancelling any active or fill-forwards WAAPI animations that
 * would otherwise override inline style resets.
 */
export function restoreFocusElement(element: HTMLElement | null): void {
  if (!element) return;
  if (typeof element.getAnimations === "function") {
    for (const anim of element.getAnimations()) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-cancelled animations.
      }
    }
  }
  element.style.opacity = "";
  element.style.filter = "";
  element.style.transform = "";
  element.style.willChange = "";
}
