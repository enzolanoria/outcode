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
  CANVAS_ASTERISK_POLYGON,
  CANVAS_RADIAL_ANGLES,
  OUTCODE_ACCENTS,
  OUTCODE_ASTERISK_ARMS,
  OUTCODE_LOGO_VIEWBOX,
  OUTCODE_PREPAINT_SCRIPT,
  OUTCODE_PREPAINT_STYLE,
  OUTCODE_SYMBOL_PATHS,
  OUTCODE_WORDMARK_GLYPHS,
  SINGULARITY_TIMELINE,
  detectSingularityMode,
  isCriticalInteractivePathname,
  resolveSingularityStage,
} = await import("../src/lib/branding/singularity.ts");

test("Singularity 3.8s timeline maps elapsed milliseconds across all 6 stages and completion", () => {
  assert.equal(resolveSingularityStage(0), "init");
  assert.equal(resolveSingularityStage(549), "init");
  assert.equal(resolveSingularityStage(550), "collapse");
  assert.equal(resolveSingularityStage(1499), "collapse");
  assert.equal(resolveSingularityStage(1500), "singularity");
  assert.equal(resolveSingularityStage(1849), "singularity");
  assert.equal(resolveSingularityStage(1850), "reconstruct");
  assert.equal(resolveSingularityStage(2449), "reconstruct");
  assert.equal(resolveSingularityStage(2450), "wordmark");
  assert.equal(resolveSingularityStage(3199), "wordmark");
  assert.equal(resolveSingularityStage(3200), "expand");
  assert.equal(resolveSingularityStage(3799), "expand");
  assert.equal(resolveSingularityStage(3800), "done");
  assert.equal(SINGULARITY_TIMELINE.totalDurationMs, 3800);
  assert.ok(SINGULARITY_TIMELINE.safetyDeadlineMs > SINGULARITY_TIMELINE.totalDurationMs);
  assert.ok(SINGULARITY_TIMELINE.bootstrapFailsafeMs > SINGULARITY_TIMELINE.safetyDeadlineMs);
});

test("Singularity mode detection plays on full landing loads, skips client-side nav and reduced motion, and uses lite fallback", () => {
  assert.equal(detectSingularityMode({ reducedMotion: true, pendingFullPageLoad: true }), "skip");
  // Client-side navigation back to `/` does not have pendingFullPageLoad armed.
  assert.equal(detectSingularityMode({ reducedMotion: false, pendingFullPageLoad: false }), "skip");
  assert.equal(
    detectSingularityMode({
      reducedMotion: false,
      pendingFullPageLoad: true,
      hardwareConcurrency: 2,
    }),
    "lite",
  );
  assert.equal(
    detectSingularityMode({
      reducedMotion: false,
      pendingFullPageLoad: true,
      deviceMemory: 2,
    }),
    "lite",
  );
  assert.equal(
    detectSingularityMode({
      reducedMotion: false,
      pendingFullPageLoad: true,
      saveData: true,
    }),
    "lite",
  );
  assert.equal(
    detectSingularityMode({
      reducedMotion: false,
      pendingFullPageLoad: true,
      hasCanvas: false,
    }),
    "lite",
  );
  assert.equal(
    detectSingularityMode({
      reducedMotion: false,
      pendingFullPageLoad: true,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      saveData: false,
      hasCanvas: true,
    }),
    "full",
  );
});

test("Global pre-paint head boot covers all routes on refresh with theme restoration, failsafe, and critical-route click-dismiss guard", () => {
  assert.equal(isCriticalInteractivePathname("/"), false);
  assert.equal(isCriticalInteractivePathname("/dashboard"), false);
  assert.equal(isCriticalInteractivePathname("/practice"), false);
  assert.equal(isCriticalInteractivePathname("/practice/pair-signal"), true);
  assert.equal(isCriticalInteractivePathname("/matches/123"), true);

  // Critical style provides both dark and light pre-paint covers plus reduced-motion bypass.
  assert.match(OUTCODE_PREPAINT_STYLE, /#210f18/);
  assert.match(OUTCODE_PREPAINT_STYLE, /#fff5f3/);
  assert.match(OUTCODE_PREPAINT_STYLE, /prefers-reduced-motion:reduce/);

  // Global boot script restores theme before arming Singularity on any route,
  // supports one-shot suppression for internal auth redirects, and includes failsafe.
  assert.match(OUTCODE_PREPAINT_SCRIPT, /outcode-theme/);
  assert.match(OUTCODE_PREPAINT_SCRIPT, /__outcodeSingularityPending/);
  assert.match(OUTCODE_PREPAINT_SCRIPT, /outcode-singularity-skip-next/);
  assert.doesNotMatch(OUTCODE_PREPAINT_SCRIPT, /outcode-singularity-seen/);
  assert.doesNotMatch(OUTCODE_PREPAINT_SCRIPT, /location\.pathname/);
  assert.match(
    OUTCODE_PREPAINT_SCRIPT,
    new RegExp(String(SINGULARITY_TIMELINE.bootstrapFailsafeMs)),
  );
});

test("Outcode Singularity geometry preserves authentic logo components and center-outward wordmark", () => {
  assert.equal(OUTCODE_ASTERISK_ARMS.length, 5);
  assert.equal(CANVAS_RADIAL_ANGLES.length, 5);
  assert.ok(CANVAS_ASTERISK_POLYGON.length >= 15);
  assert.ok(OUTCODE_SYMBOL_PATHS.asterisk.startsWith("M578 352"));
  assert.ok(OUTCODE_SYMBOL_PATHS.topBracket.startsWith("M571 274"));
  assert.ok(OUTCODE_SYMBOL_PATHS.bottomBracket.startsWith("M477 450"));

  const word = OUTCODE_WORDMARK_GLYPHS.map((g) => g.char).join("");
  assert.equal(word, "outcode");
  assert.deepEqual(
    OUTCODE_WORDMARK_GLYPHS.map((g) => g.rank),
    [3, 2, 1, 0, 1, 2, 3],
  );
  assert.equal(OUTCODE_ACCENTS.dashes.length, 3);
  assert.equal(OUTCODE_LOGO_VIEWBOX.width, 1360);
  assert.equal(OUTCODE_LOGO_VIEWBOX.height, 386);
});
