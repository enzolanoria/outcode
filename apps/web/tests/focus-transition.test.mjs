import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  FOCUS_TRANSITION_CONFIG,
  buildFocusKeyframes,
  detectFocusTransitionMode,
  isFocusExcludedPathname,
  restoreFocusElement,
  shouldTriggerFocusTransition,
} = await import("../src/lib/motion/focus-transition.ts");

test("Focus transition config matches exact opacity, blur, scale, duration, and cubic-bezier spec", () => {
  assert.equal(FOCUS_TRANSITION_CONFIG.initialOpacity, 0);
  assert.equal(FOCUS_TRANSITION_CONFIG.finalOpacity, 1);
  assert.equal(FOCUS_TRANSITION_CONFIG.initialBlurPx, 4);
  assert.equal(FOCUS_TRANSITION_CONFIG.initialScale, 0.99);
  assert.equal(FOCUS_TRANSITION_CONFIG.finalScale, 1);
  assert.equal(FOCUS_TRANSITION_CONFIG.durationSec, 0.18);
  assert.equal(FOCUS_TRANSITION_CONFIG.liteDurationSec, 0.14);
  assert.deepEqual(FOCUS_TRANSITION_CONFIG.ease, [0.2, 0.7, 0.2, 1]);

  const full = buildFocusKeyframes("full");
  assert.deepEqual(full, {
    opacity: [0, 1],
    scale: [0.99, 1],
    filter: ["blur(4px)", "blur(0px)"],
  });

  // Constrained devices omit expensive GPU blur filters.
  const lite = buildFocusKeyframes("lite");
  assert.deepEqual(lite, {
    opacity: [0, 1],
    scale: [0.99, 1],
  });
  assert.equal("filter" in lite, false);
});

test("Focus excludes landing page, Monaco workbench, and active match routes while allowing internal account routes", () => {
  assert.equal(isFocusExcludedPathname("/"), true);
  assert.equal(isFocusExcludedPathname("/practice/pair-signal"), true);
  assert.equal(isFocusExcludedPathname("/matches/abc-123"), true);
  assert.equal(isFocusExcludedPathname(null), true);

  assert.equal(isFocusExcludedPathname("/dashboard"), false);
  assert.equal(isFocusExcludedPathname("/first-commit"), false);
  assert.equal(isFocusExcludedPathname("/practice"), false);
  assert.equal(isFocusExcludedPathname("/profile"), false);
  assert.equal(isFocusExcludedPathname("/rooms"), false);
  assert.equal(isFocusExcludedPathname("/rooms/ABC123"), false);
  assert.equal(isFocusExcludedPathname("/admin/analytics"), false);
  assert.equal(isFocusExcludedPathname("/login"), false);
});

test("Focus mode detection respects reduced motion and constrained hardware", () => {
  assert.equal(detectFocusTransitionMode({ reducedMotion: true }), "none");
  assert.equal(detectFocusTransitionMode({ reducedMotion: false, hardwareConcurrency: 2 }), "lite");
  assert.equal(detectFocusTransitionMode({ reducedMotion: false, deviceMemory: 2 }), "lite");
  assert.equal(detectFocusTransitionMode({ reducedMotion: false, saveData: true }), "lite");
  assert.equal(
    detectFocusTransitionMode({
      reducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      saveData: false,
    }),
    "full",
  );
});

test("Focus triggers only on genuine pathname changes after hydration and never replays on same-route updates", () => {
  // Initial cold SSR load stays immediately crisp (no blank frame or hydration flash).
  assert.equal(
    shouldTriggerFocusTransition({
      pathname: "/dashboard",
      previousPathname: null,
      appAlreadyHydrated: false,
      mode: "full",
    }),
    false,
  );

  // Client-side cross-layout entry (e.g. `/` -> `/dashboard`) triggers Focus.
  assert.equal(
    shouldTriggerFocusTransition({
      pathname: "/dashboard",
      previousPathname: null,
      appAlreadyHydrated: true,
      mode: "full",
    }),
    true,
  );

  // Internal route change (Dashboard -> First Commit / Practice / Profile) triggers Focus.
  assert.equal(
    shouldTriggerFocusTransition({
      pathname: "/first-commit",
      previousPathname: "/dashboard",
      appAlreadyHydrated: true,
      mode: "full",
    }),
    true,
  );

  // Same pathname (re-render, query-param filter change, or router.refresh()) never replays.
  assert.equal(
    shouldTriggerFocusTransition({
      pathname: "/practice",
      previousPathname: "/practice",
      appAlreadyHydrated: true,
      mode: "full",
    }),
    false,
  );

  // Reduced motion never triggers.
  assert.equal(
    shouldTriggerFocusTransition({
      pathname: "/profile",
      previousPathname: "/dashboard",
      appAlreadyHydrated: true,
      mode: "none",
    }),
    false,
  );

  // Never competes with an active Singularity refresh reveal.
  assert.equal(
    shouldTriggerFocusTransition({
      pathname: "/profile",
      previousPathname: "/dashboard",
      appAlreadyHydrated: true,
      mode: "full",
      singularityState: "playing",
    }),
    false,
  );
});

test("restoreFocusElement cancels active WAAPI animations and clears all residual blur/opacity/scale styles", () => {
  assert.ok(FOCUS_TRANSITION_CONFIG.safetyDeadlineMs > FOCUS_TRANSITION_CONFIG.durationSec * 1000);

  let cancelledCount = 0;
  const mockElement = {
    style: {
      opacity: "0.2",
      filter: "blur(3.2px)",
      transform: "scale(0.992)",
      willChange: "opacity, transform, filter",
    },
    getAnimations() {
      return [
        { cancel: () => void (cancelledCount += 1) },
        { cancel: () => void (cancelledCount += 1) },
      ];
    },
  };

  restoreFocusElement(mockElement);
  assert.equal(cancelledCount, 2);
  assert.equal(mockElement.style.opacity, "");
  assert.equal(mockElement.style.filter, "");
  assert.equal(mockElement.style.transform, "");
  assert.equal(mockElement.style.willChange, "");
});
