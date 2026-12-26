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
  CHROMATIC_SHIFT_DURATION_MS,
  THEME_STORAGE_KEY,
  resolveNextTheme,
  shouldAnimateChromaticShift,
} = await import("../src/lib/theme/chromatic-shift.ts");

test("Chromatic Shift resolves theme toggle targets and respects reduced motion and Singularity playback", () => {
  assert.equal(THEME_STORAGE_KEY, "outcode-theme");
  assert.ok(CHROMATIC_SHIFT_DURATION_MS >= 500 && CHROMATIC_SHIFT_DURATION_MS <= 700);

  assert.equal(resolveNextTheme(undefined), "light");
  assert.equal(resolveNextTheme("dark"), "light");
  assert.equal(resolveNextTheme("light"), "dark");

  assert.equal(
    shouldAnimateChromaticShift({ reducedMotion: false, singularityState: "done" }),
    true,
  );
  assert.equal(
    shouldAnimateChromaticShift({ reducedMotion: false, singularityState: "skip" }),
    true,
  );
  assert.equal(
    shouldAnimateChromaticShift({ reducedMotion: true, singularityState: "done" }),
    false,
  );
  assert.equal(
    shouldAnimateChromaticShift({ reducedMotion: false, singularityState: "active" }),
    false,
  );
  assert.equal(
    shouldAnimateChromaticShift({ reducedMotion: false, singularityState: "playing" }),
    false,
  );
});
