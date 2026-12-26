export const SINGULARITY_TIMELINE = {
  initStartMs: 0,
  collapseStartMs: 550,
  singularityStartMs: 1500,
  reconstructStartMs: 1850,
  wordmarkStartMs: 2450,
  expandStartMs: 3200,
  totalDurationMs: 3800,
  liteDurationMs: 3200,
  safetyDeadlineMs: 5200,
  bootstrapFailsafeMs: 6000,
} as const;

export type SingularityStage =
  "init" | "collapse" | "singularity" | "reconstruct" | "wordmark" | "expand" | "done";

export type SingularityMode = "skip" | "lite" | "full";

export type SingularityEnvironment = {
  reducedMotion: boolean;
  /** True only when the document booted directly on `/` (full load or refresh). */
  pendingFullPageLoad: boolean;
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  saveData?: boolean;
  hasCanvas?: boolean;
};

export const SINGULARITY_SKIP_NEXT_KEY = "outcode-singularity-skip-next";

export function isCriticalInteractivePathname(pathname: string): boolean {
  return pathname.startsWith("/matches/") || pathname.startsWith("/practice/");
}

/**
 * One-shot guard used strictly before internal hard redirects (e.g. sign-in or
 * sign-out `window.location.assign`) so auth transitions do not unexpectedly
 * replay Singularity while genuine browser refreshes and direct URL loads still do.
 */
export function suppressNextSingularityOnce(): void {
  try {
    window.sessionStorage.setItem(SINGULARITY_SKIP_NEXT_KEY, "1");
  } catch {
    // Ignore restricted storage.
  }
}

export function detectSingularityMode(env: SingularityEnvironment): SingularityMode {
  if (env.reducedMotion || !env.pendingFullPageLoad) return "skip";
  if (env.hasCanvas === false) return "lite";
  if (env.saveData) return "lite";
  if (typeof env.hardwareConcurrency === "number" && env.hardwareConcurrency <= 2) return "lite";
  if (typeof env.deviceMemory === "number" && env.deviceMemory <= 2) return "lite";
  return "full";
}

export function resolveSingularityStage(elapsedMs: number): SingularityStage {
  if (elapsedMs < SINGULARITY_TIMELINE.collapseStartMs) return "init";
  if (elapsedMs < SINGULARITY_TIMELINE.singularityStartMs) return "collapse";
  if (elapsedMs < SINGULARITY_TIMELINE.reconstructStartMs) return "singularity";
  if (elapsedMs < SINGULARITY_TIMELINE.wordmarkStartMs) return "reconstruct";
  if (elapsedMs < SINGULARITY_TIMELINE.expandStartMs) return "wordmark";
  if (elapsedMs < SINGULARITY_TIMELINE.totalDurationMs) return "expand";
  return "done";
}

/**
 * Inline critical CSS rendered in `<head>` so a theme-accurate backdrop exists
 * before the first browser paint, even on slow networks before external CSS loads.
 * When JavaScript is unavailable, `data-singularity` is never set so the page
 * renders immediately without obstruction.
 */
export const OUTCODE_PREPAINT_STYLE = `html{background:#210f18;color-scheme:dark}
html[data-theme="light"]{background:#fff5f3;color-scheme:light}
html[data-singularity="active"]::before{content:"";position:fixed;inset:0;z-index:90;background:#210f18;background:var(--color-base,#210f18);pointer-events:none}
html[data-theme="light"][data-singularity="active"]::before{background:#fff5f3;background:var(--color-base,#fff5f3)}
@media (prefers-reduced-motion:reduce){html[data-singularity="active"]::before{display:none!important}}`;

/**
 * Synchronous `<head>` boot script running strictly before `<body>` parses:
 * 1. Restores the saved Cherry Protocol theme to eliminate theme flashes on every route.
 * 2. Arms Singularity on every full page load or browser refresh (any route),
 *    skipping reduced-motion and never re-running during client-side navigation.
 * 3. Installs a failsafe timeout so stalled hydration can never block the page.
 */
export const OUTCODE_PREPAINT_SCRIPT = `try{
  var d=document.documentElement;
  try{if(localStorage.getItem("outcode-theme")==="light"){d.dataset.theme="light";}}catch(e){}
  var skipOnce=false;
  try{
    if(sessionStorage.getItem(${JSON.stringify(SINGULARITY_SKIP_NEXT_KEY)})==="1"){
      sessionStorage.removeItem(${JSON.stringify(SINGULARITY_SKIP_NEXT_KEY)});
      skipOnce=true;
    }
  }catch(e){}
  var rm=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(!rm&&!skipOnce){
    window.__outcodeSingularityPending=true;
    d.dataset.singularity="active";
    window.__outcodeSingularityGuard=window.setTimeout(function(){
      if(d.dataset.singularity==="active"){
        d.dataset.singularity="done";
        window.__outcodeSingularityPending=false;
      }
    },${SINGULARITY_TIMELINE.bootstrapFailsafeMs});
  }else{
    window.__outcodeSingularityPending=false;
    d.dataset.singularity="skip";
  }
}catch(e){
  window.__outcodeSingularityPending=false;
  document.documentElement.dataset.singularity="skip";
}`;

/**
 * Exact geometry derived from `apps/web/public/branding/favicon.svg` and
 * `apps/web/public/branding/outcode-logo.png` (2172 x 724 source coordinate space).
 */
export const OUTCODE_LOGO_VIEWBOX = {
  minX: 420,
  minY: 180,
  width: 1360,
  height: 386,
  sourceWidth: 2172,
  sourceHeight: 724,
  symbolCenterX: 612,
  symbolCenterY: 373,
  asteriskCenterX: 574,
  asteriskCenterY: 372,
  /** Horizontal shift (%) that places the symbol dead-center before Stage 5 glide. */
  symbolCenteredShiftPct: 35.88,
} as const;

export const OUTCODE_SYMBOL_PATHS = {
  asterisk:
    "M578 352 628 269Q633 259 646 262L678 267Q697 271 682 289L610 362 702 344Q725 340 713 362L685 410Q680 422 665 417L597 391 616 458Q621 474 604 477L556 483Q534 485 541 466L562 397 451 444Q421 450 430 423L438 396Q441 386 454 385L548 370 474 328Q461 320 476 310L513 283Q525 275 535 289Z",
  topBracket:
    "M571 274 597 227Q605 212 623 212H782Q804 212 795 232L760 300H704L728 253Q732 242 719 242H635Q622 242 616 254L605 274Z",
  bottomBracket: "M477 450H515L495 491Q489 503 505 503H648Q636 533 610 533H459Q433 533 444 510Z",
} as const;

export type AsteriskArmSector = {
  id: string;
  /** SVG polygon wedge isolating this individual arm from the exact asterisk path. */
  clipPoints: string;
  /** Initial 3D launch vector (px) before locking into place. */
  fromX: number;
  fromY: number;
  fromRotateX: number;
  fromRotateY: number;
  delaySec: number;
};

/**
 * Five exact angular wedges around (574, 372) that split the original Outcode
 * 5-arm asterisk path into 5 interlocking geometric petals for Stage 4 reconstruction.
 */
export const OUTCODE_ASTERISK_ARMS: readonly AsteriskArmSector[] = [
  {
    id: "arm-top-right",
    clipPoints: "574,372 560,220 755,220 720,330",
    fromX: 30,
    fromY: -38,
    fromRotateX: -50,
    fromRotateY: 44,
    delaySec: 0,
  },
  {
    id: "arm-right",
    clipPoints: "574,372 720,330 760,330 740,445 628,430",
    fromX: 46,
    fromY: 8,
    fromRotateX: 24,
    fromRotateY: 58,
    delaySec: 0.032,
  },
  {
    id: "arm-bottom",
    clipPoints: "574,372 628,430 645,515 510,515 544,415",
    fromX: 6,
    fromY: 44,
    fromRotateX: 56,
    fromRotateY: -20,
    delaySec: 0.064,
  },
  {
    id: "arm-left",
    clipPoints: "574,372 544,415 415,490 415,365 540,362",
    fromX: -48,
    fromY: 16,
    fromRotateX: -20,
    fromRotateY: -58,
    delaySec: 0.096,
  },
  {
    id: "arm-top-left",
    clipPoints: "574,372 540,362 415,365 445,235 560,220",
    fromX: -32,
    fromY: -36,
    fromRotateX: -54,
    fromRotateY: -40,
    delaySec: 0.128,
  },
];

export type WordmarkGlyphSlice = {
  id: string;
  char: string;
  /** CSS clip-path polygon in percentages of the 1360x386 lockup frame. */
  clipPath: string;
  /** Center-outward stagger rank (0 = center 'c', 3 = outer 'o' & 'e'). */
  rank: number;
  /** Initial horizontal pull toward the center of the wordmark (px). */
  fromX: number;
  /** Initial 3D yaw angle (deg) flattening to 0 on arrival. */
  fromRotateY: number;
};

/**
 * Helper to convert source 2172x724 pixel coordinates into lockup-frame percentages
 * (viewBox x: 420..1780, y: 180..566) for pixel-exact glyph isolation.
 */
function poly(points: readonly (readonly [number, number])[]): string {
  return `polygon(${points
    .map(([x, y]) => {
      const px = (((x - OUTCODE_LOGO_VIEWBOX.minX) / OUTCODE_LOGO_VIEWBOX.width) * 100).toFixed(2);
      const py = (((y - OUTCODE_LOGO_VIEWBOX.minY) / OUTCODE_LOGO_VIEWBOX.height) * 100).toFixed(2);
      return `${px}% ${py}%`;
    })
    .join(", ")})`;
}

/**
 * Pixel-measured slanted glyph slices of the original `outcode-logo.png` wordmark.
 * Each slice isolates one exact letter with zero bleed across the italic slant.
 */
export const OUTCODE_WORDMARK_GLYPHS: readonly WordmarkGlyphSlice[] = [
  {
    id: "glyph-o1",
    char: "o",
    clipPath: poly([
      [764, 304],
      [920, 240],
      [884, 450],
      [734, 450],
    ]),
    rank: 3,
    fromX: 28,
    fromRotateY: -24,
  },
  {
    id: "glyph-u",
    char: "u",
    clipPath: poly([
      [920, 240],
      [1068, 240],
      [1026, 450],
      [884, 450],
    ]),
    rank: 2,
    fromX: 20,
    fromRotateY: -18,
  },
  {
    id: "glyph-t",
    char: "t",
    clipPath: poly([
      [1068, 240],
      [1162, 240],
      [1144, 330],
      [1115, 365],
      [1124, 450],
      [1026, 450],
    ]),
    rank: 1,
    fromX: 12,
    fromRotateY: -12,
  },
  {
    id: "glyph-c",
    char: "c",
    clipPath: poly([
      [1162, 240],
      [1288, 240],
      [1252, 450],
      [1124, 450],
      [1115, 365],
      [1144, 330],
    ]),
    rank: 0,
    fromX: 0,
    fromRotateY: 0,
  },
  {
    id: "glyph-o2",
    char: "o",
    clipPath: poly([
      [1288, 240],
      [1432, 240],
      [1394, 450],
      [1252, 450],
    ]),
    rank: 1,
    fromX: -12,
    fromRotateY: 12,
  },
  {
    id: "glyph-d",
    char: "d",
    clipPath: poly([
      [1432, 240],
      [1598, 240],
      [1574, 320],
      [1555, 380],
      [1538, 450],
      [1394, 450],
    ]),
    rank: 2,
    fromX: -20,
    fromRotateY: 18,
  },
  {
    id: "glyph-e",
    char: "e",
    clipPath: poly([
      [1598, 240],
      [1714, 240],
      [1701, 382],
      [1695, 450],
      [1538, 450],
      [1555, 380],
      [1574, 320],
    ]),
    rank: 3,
    fromX: -28,
    fromRotateY: 24,
  },
];

export const OUTCODE_ACCENTS = {
  underlineBar: "669,467 1438,467 1411,497 652,497",
  dashes: [
    "1466,467 1496,467 1468,497 1440,497",
    "1518,467 1548,467 1520,497 1492,497",
    "1570,467 1599,467 1572,497 1544,497",
  ] as const,
  period: { cx: 1731.5, cy: 417.5, r: 27 } as const,
} as const;

/**
 * Normalized 2D silhouette vertices of Outcode's 5-arm asterisk and angled brackets
 * (centered at origin, radius ~1.0) used by the 3D perspective Canvas spatial field.
 */
export const CANVAS_ASTERISK_POLYGON: readonly (readonly [number, number])[] = [
  [0.03, -0.14],
  [0.37, -0.73],
  [0.75, -0.71],
  [0.25, -0.07],
  [0.98, -0.18],
  [0.76, 0.3],
  [0.16, 0.13],
  [0.29, 0.72],
  [-0.22, 0.77],
  [-0.08, 0.17],
  [-0.99, 0.49],
  [-0.94, 0.09],
  [-0.18, -0.01],
  [-0.69, -0.35],
  [-0.36, -0.63],
];

export const CANVAS_BRACKET_FRAME_TOP: readonly (readonly [number, number])[] = [
  [-0.02, -0.68],
  [0.18, -1.11],
  [1.48, -1.11],
  [1.24, -0.5],
  [0.88, -0.5],
  [1.04, -0.89],
  [0.34, -0.89],
  [0.21, -0.68],
];

export const CANVAS_BRACKET_FRAME_BOTTOM: readonly (readonly [number, number])[] = [
  [-0.68, 0.54],
  [-0.41, 0.54],
  [-0.56, 0.91],
  [0.52, 0.91],
  [0.28, 1.12],
  [-0.9, 1.12],
];

/** Five exact arm angles (radians) derived from the Outcode asterisk geometry. */
export const CANVAS_RADIAL_ANGLES: readonly number[] = [
  Math.atan2(-0.73, 0.54),
  Math.atan2(0.04, 0.92),
  Math.atan2(0.75, 0.04),
  Math.atan2(0.28, -0.96),
  Math.atan2(-0.52, -0.52),
];
