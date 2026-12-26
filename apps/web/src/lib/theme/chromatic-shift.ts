export type OutcodeTheme = "dark" | "light";

export const CHROMATIC_SHIFT_DURATION_MS = 640;
export const THEME_STORAGE_KEY = "outcode-theme";

type ChromaticWindow = Window & {
  __outcodeChromaticTimer?: number;
};

export function resolveNextTheme(currentTheme: string | undefined): OutcodeTheme {
  return currentTheme === "light" ? "dark" : "light";
}

export function shouldAnimateChromaticShift(params: {
  reducedMotion: boolean;
  singularityState?: string;
}): boolean {
  if (params.reducedMotion) return false;
  if (params.singularityState === "active" || params.singularityState === "playing") {
    return false;
  }
  return true;
}

/**
 * Triggers Chromatic Shift — a seamless atmospheric color interpolation between
 * Cherry Protocol dark and light palettes.
 * - Handles rapid consecutive toggles cleanly by resetting the active timer.
 * - Updates `document.documentElement.dataset.theme` immediately so Monaco Editor's
 *   `MutationObserver` and theme-dependent components stay synchronized.
 * - Respects `prefers-reduced-motion: reduce` and never runs on initial load.
 */
export function toggleChromaticTheme(): OutcodeTheme {
  const root = document.documentElement;
  const win = window as ChromaticWindow;
  const nextTheme = resolveNextTheme(root.dataset.theme);

  if (typeof win.__outcodeChromaticTimer === "number") {
    window.clearTimeout(win.__outcodeChromaticTimer);
    win.__outcodeChromaticTimer = undefined;
  }

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const animate = shouldAnimateChromaticShift({
    reducedMotion,
    singularityState: root.dataset.singularity,
  });

  if (animate) {
    root.dataset.themeShifting = "true";
    // Force a single style read so the browser latches the current colors before target flip.
    void root.offsetWidth;
  } else {
    delete root.dataset.themeShifting;
  }

  root.dataset.theme = nextTheme;

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch {
    // Keep the tab usable when browser storage is blocked.
  }

  if (animate) {
    win.__outcodeChromaticTimer = window.setTimeout(() => {
      delete root.dataset.themeShifting;
      win.__outcodeChromaticTimer = undefined;
    }, CHROMATIC_SHIFT_DURATION_MS);
  }

  return nextTheme;
}
