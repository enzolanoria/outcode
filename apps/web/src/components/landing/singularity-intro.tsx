"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  CANVAS_ASTERISK_POLYGON,
  CANVAS_BRACKET_FRAME_BOTTOM,
  CANVAS_BRACKET_FRAME_TOP,
  CANVAS_RADIAL_ANGLES,
  OUTCODE_ACCENTS,
  OUTCODE_ASTERISK_ARMS,
  OUTCODE_LOGO_VIEWBOX,
  OUTCODE_SYMBOL_PATHS,
  OUTCODE_WORDMARK_GLYPHS,
  SINGULARITY_TIMELINE,
  detectSingularityMode,
  isCriticalInteractivePathname,
  resolveSingularityStage,
  type SingularityMode,
  type SingularityStage,
} from "@/lib/branding/singularity";

type SingularityWindow = Window & {
  __outcodeSingularityPending?: boolean;
  __outcodeSingularityGuard?: number;
};

type Vec3 = { x: number; y: number; z: number };

type ShardParticle = {
  baseAngle: number;
  baseRadius: number;
  baseZ: number;
  length: number;
  stagger: number;
  isAccent: boolean;
  trail: { x: number; y: number }[];
};

type DepthLayer = {
  kind: "asterisk" | "brackets";
  z: number;
  scale: number;
  rx: number;
  ry: number;
  rz: number;
  stagger: number;
  isAccent: boolean;
  strokeWidth: number;
  baseAlpha: number;
};

const DEPTH_LAYERS: readonly DepthLayer[] = [
  {
    kind: "brackets",
    z: 2.55,
    scale: 1.55,
    rx: 0.24,
    ry: -0.28,
    rz: -0.08,
    stagger: 0.14,
    isAccent: false,
    strokeWidth: 1.15,
    baseAlpha: 0.22,
  },
  {
    kind: "asterisk",
    z: 2.15,
    scale: 1.32,
    rx: -0.32,
    ry: 0.24,
    rz: 0.16,
    stagger: 0.11,
    isAccent: true,
    strokeWidth: 1.2,
    baseAlpha: 0.26,
  },
  {
    kind: "brackets",
    z: 1.58,
    scale: 1.18,
    rx: -0.18,
    ry: 0.34,
    rz: 0.06,
    stagger: 0.08,
    isAccent: false,
    strokeWidth: 1.35,
    baseAlpha: 0.38,
  },
  {
    kind: "asterisk",
    z: 1.24,
    scale: 1.0,
    rx: 0.28,
    ry: -0.22,
    rz: -0.12,
    stagger: 0.05,
    isAccent: true,
    strokeWidth: 1.45,
    baseAlpha: 0.44,
  },
  {
    kind: "brackets",
    z: 0.88,
    scale: 0.88,
    rx: 0.16,
    ry: 0.2,
    rz: 0.04,
    stagger: 0.02,
    isAccent: false,
    strokeWidth: 1.5,
    baseAlpha: 0.56,
  },
  {
    kind: "asterisk",
    z: 0.68,
    scale: 0.72,
    rx: -0.2,
    ry: -0.16,
    rz: 0.09,
    stagger: 0,
    isAccent: true,
    strokeWidth: 1.6,
    baseAlpha: 0.62,
  },
];

function createShards(): ShardParticle[] {
  const shards: ShardParticle[] = [];
  const count = 32;
  for (let i = 0; i < count; i++) {
    const goldenAngle = i * 2.399963229728653;
    const armBias = CANVAS_RADIAL_ANGLES[i % CANVAS_RADIAL_ANGLES.length] ?? 0;
    const angle = i % 2 === 0 ? armBias + ((i % 7) - 3) * 0.14 : goldenAngle;
    const tier = (i % 4) / 3;
    shards.push({
      baseAngle: angle,
      baseRadius: 0.52 + tier * 0.85 + ((i * 19) % 10) * 0.025,
      baseZ: 0.75 + ((i * 13) % 17) * 0.12,
      length: 0.075 + (i % 3) * 0.035,
      stagger: ((i * 7) % 11) * 0.012,
      isAccent: i % 3 === 0,
      trail: [],
    });
  }
  return shards;
}

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeInPow(t: number, power: number): number {
  return Math.pow(clamp01(t), power);
}

function easeInOutQuart(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

function rotate3D(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y1 = p.y * cosX - p.z * sinX;
  const z1 = p.y * sinX + p.z * cosX;

  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x2 = p.x * cosY + z1 * sinY;
  const z2 = -p.x * sinY + z1 * cosY;

  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  return {
    x: x2 * cosZ - y1 * sinZ,
    y: x2 * sinZ + y1 * cosZ,
    z: z2,
  };
}

function project3D(
  p: Vec3,
  cx: number,
  cy: number,
  focal: number,
  worldScale: number,
): { x: number; y: number } {
  const depth = Math.max(0.24, p.z);
  const perspective = focal / (depth * focal + 1);
  return {
    x: cx + p.x * worldScale * perspective,
    y: cy + p.y * worldScale * perspective,
  };
}

function readThemePalette() {
  const styles = getComputedStyle(document.documentElement);
  const isLight = document.documentElement.dataset.theme === "light";
  return {
    isLight,
    accent: styles.getPropertyValue("--color-accent").trim() || (isLight ? "#c92c54" : "#ff5277"),
    ink: styles.getPropertyValue("--color-ink").trim() || (isLight ? "#351321" : "#fce8e5"),
    muted: styles.getPropertyValue("--color-muted").trim() || (isLight ? "#805266" : "#c29ba9"),
    border: styles.getPropertyValue("--color-border").trim() || (isLight ? "#e5c5cf" : "#563043"),
  };
}

const PRECISION_EASE: readonly [number, number, number, number] = [0.16, 1, 0.3, 1];
const GLIDE_EASE: readonly [number, number, number, number] = [0.22, 1, 0.36, 1];

export function SingularityIntro() {
  const maskId = useId();
  const pathname = usePathname();
  const [mode, setMode] = useState<SingularityMode>("skip");
  const [stage, setStage] = useState<SingularityStage>("done");
  const [mounted, setMounted] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lockupRef = useRef<HTMLDivElement | null>(null);
  const portalGroupRef = useRef<SVGGElement | null>(null);
  const portalRimRef = useRef<SVGGElement | null>(null);
  const finishedRef = useRef(false);
  const initialPathnameRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const deadlineTimerRef = useRef<number | null>(null);
  const portalCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const finishIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (deadlineTimerRef.current !== null) {
      window.clearTimeout(deadlineTimerRef.current);
      deadlineTimerRef.current = null;
    }

    const win = window as SingularityWindow;
    if (typeof win.__outcodeSingularityGuard === "number") {
      window.clearTimeout(win.__outcodeSingularityGuard);
    }
    win.__outcodeSingularityPending = false;
    document.documentElement.dataset.singularity = "done";
    setStage("done");
    setMode("skip");
  }, []);

  useEffect(() => {
    const win = window as SingularityWindow;
    if (typeof win.__outcodeSingularityGuard === "number") {
      window.clearTimeout(win.__outcodeSingularityGuard);
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pendingFullPageLoad = win.__outcodeSingularityPending === true;

    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };

    let hasCanvas = false;
    try {
      const testCanvas = document.createElement("canvas");
      hasCanvas = Boolean(testCanvas.getContext("2d"));
    } catch {
      // Leave hasCanvas false when 2D canvas creation is unavailable.
    }

    const detected = detectSingularityMode({
      reducedMotion,
      pendingFullPageLoad,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      saveData: Boolean(nav.connection?.saveData),
      hasCanvas,
    });

    if (detected === "skip") {
      win.__outcodeSingularityPending = false;
      if (document.documentElement.dataset.singularity === "active") {
        document.documentElement.dataset.singularity = "skip";
      }
      return;
    }

    // Preload authentic brand artwork so Stage 5 glyph masks render instantly.
    const preload = new window.Image();
    preload.src = "/branding/outcode-logo.png";

    finishedRef.current = false;
    initialPathnameRef.current = window.location.pathname;
    // Keep dataset.singularity === "active" until the opaque overlay commits in useLayoutEffect
    // so there is never an uncovered frame between the pre-paint cover and React mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Client-only mount gate avoids SSR hydration mismatch.
    setMode(detected);
    setStage("init");
    setMounted(true);

    deadlineTimerRef.current = window.setTimeout(() => {
      finishIntro();
    }, SINGULARITY_TIMELINE.safetyDeadlineMs);

    return () => {
      if (deadlineTimerRef.current !== null) {
        window.clearTimeout(deadlineTimerRef.current);
        deadlineTimerRef.current = null;
      }
    };
  }, [finishIntro]);

  // If the user triggers client-side navigation (e.g. Back/Forward) mid-playback,
  // dismiss Singularity immediately so the destination route is never obstructed.
  useEffect(() => {
    if (!mounted || mode === "skip" || stage === "done") return;
    if (initialPathnameRef.current !== null && pathname !== initialPathnameRef.current) {
      finishIntro();
    }
  }, [pathname, mounted, mode, stage, finishIntro]);

  // Switch `active` -> `playing` strictly after `.singularity-overlay` (z-index: 95) is
  // committed to the DOM above `html[data-singularity="active"]::before` (z-index: 90).
  useLayoutEffect(() => {
    if (!mounted || mode === "skip" || stage === "done") return;
    if (document.documentElement.dataset.singularity === "active") {
      document.documentElement.dataset.singularity = "playing";
    }
  }, [mounted, mode, stage]);

  useEffect(() => {
    if (!mounted || mode === "skip") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finishIntro();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        finishIntro();
      }
    };

    const motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) finishIntro();
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("visibilitychange", handleVisibility);
    motionMedia.addEventListener("change", handleMotionChange);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("visibilitychange", handleVisibility);
      motionMedia.removeEventListener("change", handleMotionChange);
    };
  }, [mounted, mode, finishIntro]);

  useEffect(() => {
    if (!mounted || mode === "skip") return;

    const canvas = canvasRef.current;
    const ctx = mode === "full" && canvas ? canvas.getContext("2d") : null;
    const shards = mode === "full" ? createShards() : [];
    let palette = readThemePalette();
    let viewportW = window.innerWidth;
    let viewportH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const measureLayout = () => {
      viewportW = window.innerWidth;
      viewportH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      palette = readThemePalette();

      if (canvas && ctx) {
        canvas.width = Math.max(1, Math.floor(viewportW * dpr));
        canvas.height = Math.max(1, Math.floor(viewportH * dpr));
        canvas.style.width = `${viewportW}px`;
        canvas.style.height = `${viewportH}px`;
      }

      const lockupRect = lockupRef.current?.getBoundingClientRect();
      if (lockupRect && lockupRect.width > 0 && lockupRect.height > 0) {
        const relX =
          (OUTCODE_LOGO_VIEWBOX.asteriskCenterX - OUTCODE_LOGO_VIEWBOX.minX) /
          OUTCODE_LOGO_VIEWBOX.width;
        const relY =
          (OUTCODE_LOGO_VIEWBOX.asteriskCenterY - OUTCODE_LOGO_VIEWBOX.minY) /
          OUTCODE_LOGO_VIEWBOX.height;
        portalCenterRef.current = {
          x: lockupRect.left + lockupRect.width * relX,
          y: lockupRect.top + lockupRect.height * relY,
        };
      } else {
        portalCenterRef.current = { x: viewportW * 0.5, y: viewportH * 0.5 };
      }
    };

    measureLayout();
    window.addEventListener("resize", measureLayout, { passive: true });

    const startTime = performance.now();
    let currentStage: SingularityStage = "init";
    let revealTriggered = false;
    const timeScale =
      mode === "lite"
        ? SINGULARITY_TIMELINE.totalDurationMs / SINGULARITY_TIMELINE.liteDurationMs
        : 1;

    const drawPolygon3D = (
      context: CanvasRenderingContext2D,
      points: readonly (readonly [number, number])[],
      scaleFactor: number,
      rx: number,
      ry: number,
      rz: number,
      zPos: number,
      worldScale: number,
      focal: number,
      cx: number,
      cy: number,
      swirl: number,
    ) => {
      context.beginPath();
      for (let i = 0; i < points.length; i++) {
        const [px, py] = points[i];
        const r = Math.hypot(px, py);
        const theta = Math.atan2(py, px) + swirl * (1.2 / (r + 0.35));
        const sx = Math.cos(theta) * r * scaleFactor;
        const sy = Math.sin(theta) * r * scaleFactor;
        const rotated = rotate3D({ x: sx, y: sy, z: 0 }, rx, ry, rz);
        const projected = project3D(
          { x: rotated.x, y: rotated.y, z: rotated.z + zPos },
          cx,
          cy,
          focal,
          worldScale,
        );
        if (i === 0) context.moveTo(projected.x, projected.y);
        else context.lineTo(projected.x, projected.y);
      }
      context.closePath();
      context.stroke();
    };

    const drawSpatialCanvas = (elapsedMs: number) => {
      if (!ctx || !canvas) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, viewportW, viewportH);

      // Stop canvas rendering shortly after Stage 4 begins to free GPU/CPU for SVG & Motion.
      if (elapsedMs > SINGULARITY_TIMELINE.reconstructStartMs + 210) return;

      const cx = viewportW * 0.5;
      const cy = viewportH * 0.5;
      const minDim = Math.min(viewportW, viewportH);
      const worldScale = Math.min(minDim * 0.34, 290);
      const focal = 1.15;

      const initProgress = easeOutCubic(elapsedMs / SINGULARITY_TIMELINE.collapseStartMs);
      const collapseSpan =
        SINGULARITY_TIMELINE.singularityStartMs - SINGULARITY_TIMELINE.collapseStartMs;
      const collapseRaw = clamp01(
        (elapsedMs - SINGULARITY_TIMELINE.collapseStartMs) / collapseSpan,
      );
      const singularitySpan =
        SINGULARITY_TIMELINE.reconstructStartMs - SINGULARITY_TIMELINE.singularityStartMs;
      const singularityRaw = clamp01(
        (elapsedMs - SINGULARITY_TIMELINE.singularityStartMs) / singularitySpan,
      );

      // Brief gravitational anticipation breath at the start of Stage 2 before violent infall.
      const anticipationBreath = Math.sin(clamp01(collapseRaw / 0.18) * Math.PI) * 0.045;

      // 1. Subtle 5-axis vanishing reticle derived from Outcode's asterisk angles.
      if (elapsedMs < SINGULARITY_TIMELINE.reconstructStartMs) {
        const axisFade =
          elapsedMs < SINGULARITY_TIMELINE.singularityStartMs
            ? initProgress * (1 - easeInPow(collapseRaw, 2.3) * 0.72)
            : (1 - singularityRaw) * 0.28;
        if (axisFade > 0.01) {
          ctx.save();
          ctx.strokeStyle = palette.border;
          ctx.lineWidth = 1;
          ctx.globalAlpha = axisFade * (palette.isLight ? 0.5 : 0.42);
          const maxRay = Math.hypot(viewportW, viewportH) * 0.52;
          const innerGap = 14 + (1 - easeInPow(collapseRaw, 1.9)) * 36;
          for (let i = 0; i < CANVAS_RADIAL_ANGLES.length; i++) {
            const angle = CANVAS_RADIAL_ANGLES[i] + easeInPow(collapseRaw, 2.6) * 0.36;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            ctx.beginPath();
            ctx.moveTo(cx + cos * innerGap, cy + sin * innerGap);
            ctx.lineTo(cx + cos * maxRay, cy + sin * maxRay);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 2. Gravitational space-folding meridian rings (Stage 1 -> Stage 2).
      if (elapsedMs < SINGULARITY_TIMELINE.singularityStartMs + 45) {
        const ringAlphaBase = initProgress * (1 - easeInPow(collapseRaw, 3.2));
        if (ringAlphaBase > 0.01) {
          ctx.save();
          for (let rIdx = 0; rIdx < 3; rIdx++) {
            const localT = clamp01((collapseRaw - rIdx * 0.05) / (1 - rIdx * 0.05));
            const pull = easeInPow(localT, 2.55);
            const radius =
              (0.68 + rIdx * 0.44) * worldScale * (1 + anticipationBreath - pull * 0.96);
            if (radius < 2) continue;
            ctx.strokeStyle = rIdx === 1 ? palette.accent : palette.muted;
            ctx.lineWidth = rIdx === 1 ? 1.1 : 0.9;
            ctx.globalAlpha = ringAlphaBase * (rIdx === 1 ? 0.34 : 0.22);
            ctx.beginPath();
            const tilt = 0.46 + pull * 0.26;
            const rot = -0.34 + rIdx * 0.22 + pull * 1.25;
            ctx.ellipse(cx, cy, radius, radius * tilt, rot, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 3. Multi-depth 3D Outcode logo wireframe layers bending into the vanishing point.
      if (elapsedMs < SINGULARITY_TIMELINE.singularityStartMs + 40) {
        const drift = (elapsedMs / 1000) * 0.26;
        for (let i = 0; i < DEPTH_LAYERS.length; i++) {
          const layer = DEPTH_LAYERS[i];
          const localCollapse = clamp01((collapseRaw - layer.stagger) / (1 - layer.stagger));
          const infall = easeInPow(localCollapse, 2.7);
          const layerAlpha =
            easeOutCubic(clamp01((elapsedMs - i * 44) / 360)) *
            layer.baseAlpha *
            (1 - easeInPow(localCollapse, 3.6));
          if (layerAlpha <= 0.008) continue;

          const zPos = layer.z * (1 - drift * 0.12) * (1 - infall * 0.74) + 0.28;
          const scaleFactor = layer.scale * (1 + anticipationBreath - infall * 0.975);
          const rx = layer.rx + drift * 0.2 + infall * 1.32 * (i % 2 === 0 ? 1 : -1);
          const ry = layer.ry - drift * 0.16 + infall * 1.2 * (i % 2 === 0 ? -1 : 1);
          const rz = layer.rz + drift * 0.1 - anticipationBreath * 0.9 + infall * 1.78;
          const swirl = infall * infall * 1.55;

          ctx.save();
          ctx.strokeStyle = layer.isAccent ? palette.accent : palette.ink;
          ctx.lineWidth = layer.strokeWidth;
          ctx.globalAlpha = layerAlpha;
          ctx.lineJoin = "round";

          if (layer.kind === "asterisk") {
            drawPolygon3D(
              ctx,
              CANVAS_ASTERISK_POLYGON,
              scaleFactor,
              rx,
              ry,
              rz,
              zPos,
              worldScale,
              focal,
              cx,
              cy,
              swirl,
            );
          } else {
            drawPolygon3D(
              ctx,
              CANVAS_BRACKET_FRAME_TOP,
              scaleFactor,
              rx,
              ry,
              rz,
              zPos,
              worldScale,
              focal,
              cx,
              cy,
              swirl,
            );
            drawPolygon3D(
              ctx,
              CANVAS_BRACKET_FRAME_BOTTOM,
              scaleFactor,
              rx,
              ry,
              rz,
              zPos,
              worldScale,
              focal,
              cx,
              cy,
              swirl,
            );
          }
          ctx.restore();
        }

        // 4. Collapsing geometric shards with restrained directional motion trails.
        for (let i = 0; i < shards.length; i++) {
          const shard = shards[i];
          const localCollapse = clamp01((collapseRaw - shard.stagger) / (1 - shard.stagger));
          const infall = easeInPow(localCollapse, 2.6);
          const radius = shard.baseRadius * (1 + anticipationBreath * 0.7 - infall * 0.985);
          const angle = shard.baseAngle - anticipationBreath * 0.6 + infall * infall * 2.4;
          const z = Math.max(0.3, shard.baseZ * (1 - infall * 0.66));

          const pos = project3D(
            { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z },
            cx,
            cy,
            focal,
            worldScale * 1.25,
          );

          shard.trail.push(pos);
          if (shard.trail.length > 8) shard.trail.shift();

          const shardAlpha = initProgress * (1 - easeInPow(localCollapse, 4.4));
          if (shardAlpha <= 0.01) continue;

          ctx.save();
          ctx.strokeStyle = shard.isAccent ? palette.accent : palette.ink;
          ctx.lineCap = "round";
          if (collapseRaw > 0.06 && shard.trail.length >= 2) {
            for (let t = 1; t < shard.trail.length; t++) {
              const frac = t / (shard.trail.length - 1);
              ctx.globalAlpha = shardAlpha * frac * (shard.isAccent ? 0.44 : 0.28);
              ctx.lineWidth = 0.8 + frac * 1.15;
              ctx.beginPath();
              ctx.moveTo(shard.trail[t - 1].x, shard.trail[t - 1].y);
              ctx.lineTo(shard.trail[t].x, shard.trail[t].y);
              ctx.stroke();
            }
          } else {
            const seg = shard.length * worldScale * 0.32;
            const slant = -0.5;
            ctx.globalAlpha = shardAlpha * (shard.isAccent ? 0.48 : 0.3);
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(pos.x - Math.cos(slant) * seg, pos.y - Math.sin(slant) * seg);
            ctx.lineTo(pos.x + Math.cos(slant) * seg, pos.y + Math.sin(slant) * seg);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 5. Stage 3 — The Singularity (1500–1850ms): compression hold, tension ring & ignition ticks.
      if (
        elapsedMs >= SINGULARITY_TIMELINE.singularityStartMs - 70 &&
        elapsedMs <= SINGULARITY_TIMELINE.reconstructStartMs + 200
      ) {
        const preRamp = clamp01((elapsedMs - (SINGULARITY_TIMELINE.singularityStartMs - 70)) / 110);
        const postFade = 1 - clamp01((elapsedMs - SINGULARITY_TIMELINE.reconstructStartMs) / 160);
        const coreVisibility = preRamp * postFade;

        if (coreVisibility > 0.01) {
          // Two-phase core breath: compress tight, then gather energy right before 1850ms.
          const tensionWave = Math.sin(singularityRaw * Math.PI);
          const preReleasePinch = easeInPow(clamp01((singularityRaw - 0.65) / 0.35), 2);
          const coreRadius = 2.6 + tensionWave * 3.0 - preReleasePinch * 1.2;

          ctx.save();
          if (elapsedMs >= SINGULARITY_TIMELINE.singularityStartMs) {
            // Primary restrained gravitational shockwave ring.
            const waveP = easeOutCubic(
              clamp01((elapsedMs - SINGULARITY_TIMELINE.singularityStartMs) / 260),
            );
            const ringR = 5 + waveP * Math.min(68, minDim * 0.13);
            ctx.strokeStyle = palette.accent;
            ctx.lineWidth = 1.35 * (1 - waveP * 0.45);
            ctx.globalAlpha = (1 - waveP) * 0.62;
            ctx.beginPath();
            ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
            ctx.stroke();

            // Secondary inward compression ring building anticipation before Stage 4 launch.
            const tightenP = clamp01(
              (elapsedMs - (SINGULARITY_TIMELINE.singularityStartMs + 115)) / 210,
            );
            if (tightenP > 0 && tightenP < 1) {
              const tightR = 38 * (1 - easeOutCubic(tightenP)) + 4;
              ctx.strokeStyle = palette.ink;
              ctx.lineWidth = 1;
              ctx.globalAlpha = Math.sin(tightenP * Math.PI) * 0.46;
              ctx.beginPath();
              ctx.arc(cx, cy, tightR, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Five microscopic radial ignition ticks along the exact Outcode asterisk vectors.
          const tickStart = SINGULARITY_TIMELINE.reconstructStartMs - 140;
          if (elapsedMs >= tickStart) {
            const tickP = clamp01((elapsedMs - tickStart) / 210);
            const tickAlpha = Math.sin(tickP * Math.PI) * 0.68;
            ctx.strokeStyle = palette.accent;
            ctx.lineWidth = 1.5;
            ctx.globalAlpha = tickAlpha;
            for (let i = 0; i < CANVAS_RADIAL_ANGLES.length; i++) {
              const a = CANVAS_RADIAL_ANGLES[i];
              const r0 = 7 + tickP * 11;
              const r1 = 16 + tickP * 28;
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
              ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
              ctx.stroke();
            }
          }

          // Dense central singularity point.
          ctx.fillStyle = palette.accent;
          ctx.globalAlpha = coreVisibility;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(1.5, coreRadius), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = palette.ink;
          ctx.globalAlpha = coreVisibility * 0.9;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(0.8, coreRadius * 0.42), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const updatePortalExpansion = (elapsedMs: number) => {
      const portalGroup = portalGroupRef.current;
      const portalRim = portalRimRef.current;
      if (!portalGroup) return;

      if (elapsedMs < SINGULARITY_TIMELINE.expandStartMs) {
        portalGroup.setAttribute("transform", "translate(0 0) scale(0)");
        if (portalRim) {
          portalRim.setAttribute("transform", "translate(0 0) scale(0)");
          portalRim.setAttribute("opacity", "0");
        }
        return;
      }

      if (!revealTriggered) {
        revealTriggered = true;
        measureLayout();
        document.documentElement.dataset.singularity = "revealing";
      }

      const expandProgress = clamp01(
        (elapsedMs - SINGULARITY_TIMELINE.expandStartMs) /
          (SINGULARITY_TIMELINE.totalDurationMs - SINGULARITY_TIMELINE.expandStartMs),
      );
      const eased = easeInOutQuart(expandProgress);
      const { x: px, y: py } = portalCenterRef.current;
      const maxCorner = Math.max(
        Math.hypot(px, py),
        Math.hypot(viewportW - px, py),
        Math.hypot(px, viewportH - py),
        Math.hypot(viewportW - px, viewportH - py),
      );
      const targetScale = (maxCorner / 38) * 1.18;
      const scale = eased * targetScale;
      const twistDeg = -16 * eased;

      const transform = `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${twistDeg.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${-OUTCODE_LOGO_VIEWBOX.asteriskCenterX} ${-OUTCODE_LOGO_VIEWBOX.asteriskCenterY})`;
      portalGroup.setAttribute("transform", transform);

      if (portalRim) {
        portalRim.setAttribute("transform", transform);
        const rimAlpha = Math.sin(clamp01(expandProgress * 1.35) * Math.PI) * 0.55;
        portalRim.setAttribute("opacity", rimAlpha.toFixed(3));
      }
    };

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const elapsedMs = (now - startTime) * timeScale;
      const nextStage = resolveSingularityStage(elapsedMs);

      if (nextStage !== currentStage) {
        currentStage = nextStage;
        setStage(nextStage);
      }

      if (mode === "full") {
        drawSpatialCanvas(elapsedMs);
      }
      updatePortalExpansion(elapsedMs);

      if (elapsedMs >= SINGULARITY_TIMELINE.totalDurationMs) {
        finishIntro();
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", measureLayout);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [mounted, mode, finishIntro]);

  if (!mounted || mode === "skip" || stage === "done") return null;

  const showSymbol = stage === "reconstruct" || stage === "wordmark" || stage === "expand";
  const showWordmark = stage === "wordmark" || stage === "expand";
  const isExpanding = stage === "expand";
  const symbolShiftedToLockup = stage === "wordmark" || stage === "expand";
  const allowClickDismiss = isCriticalInteractivePathname(pathname);

  return (
    <div
      className={`singularity-overlay singularity-mode-${mode}`}
      data-stage={stage}
      role="presentation"
      onPointerDown={allowClickDismiss ? finishIntro : undefined}
    >
      {/* Fullscreen theme-aware backdrop punched open by Outcode's exact 5-arm geometry in Stage 6 */}
      <svg className="singularity-backdrop" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect width="100%" height="100%" fill="white" />
            <g ref={portalGroupRef} fill="black" transform="scale(0)">
              <path d={OUTCODE_SYMBOL_PATHS.asterisk} />
              <circle
                cx={OUTCODE_LOGO_VIEWBOX.asteriskCenterX}
                cy={OUTCODE_LOGO_VIEWBOX.asteriskCenterY}
                r="46"
              />
            </g>
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          className="singularity-backdrop-fill"
          mask={`url(#${maskId})`}
        />
        <g ref={portalRimRef} opacity="0" fill="none" className="singularity-portal-rim">
          <path d={OUTCODE_SYMBOL_PATHS.asterisk} vectorEffect="non-scaling-stroke" />
        </g>
      </svg>

      {/* Full-mode 3D perspective spatial field canvas (Stages 1–3) */}
      {mode === "full" && (
        <canvas ref={canvasRef} className="singularity-canvas" aria-hidden="true" />
      )}

      {/* Lite-mode lightweight GPU-composited geometric convergence (Stages 1–3) */}
      {mode === "lite" && (stage === "init" || stage === "collapse" || stage === "singularity") && (
        <div className="singularity-lite-field" aria-hidden="true">
          <span className="singularity-lite-ring singularity-lite-ring-outer" />
          <span className="singularity-lite-ring singularity-lite-ring-inner" />
          <span className="singularity-lite-core" />
        </div>
      )}

      {/* Stage 4 (3D-to-flat Symbol Reconstruction) + Stage 5 (Kinetic Wordmark) */}
      <div className="singularity-stage" aria-hidden="true">
        <motion.div
          ref={lockupRef}
          className="singularity-lockup"
          initial={false}
          animate={
            isExpanding
              ? { scale: 1.14, opacity: 0, filter: "blur(0px)" }
              : { scale: 1, opacity: 1, filter: "blur(0px)" }
          }
          transition={{ duration: 0.34, ease: PRECISION_EASE }}
        >
          {/* Reconstructed Outcode Symbol (exact favicon.svg geometry, 1850–2450ms) */}
          {showSymbol && (
            <motion.div
              className="singularity-symbol-plane"
              initial={{ x: `${OUTCODE_LOGO_VIEWBOX.symbolCenteredShiftPct}%` }}
              animate={{
                x: symbolShiftedToLockup ? "0%" : `${OUTCODE_LOGO_VIEWBOX.symbolCenteredShiftPct}%`,
              }}
              transition={{ duration: 0.42, ease: GLIDE_EASE }}
            >
              {/* Five interlocking asterisk arms emerging from 3D depth into flat precision */}
              {OUTCODE_ASTERISK_ARMS.map((arm) => (
                <motion.svg
                  key={arm.id}
                  className="singularity-layer-svg"
                  viewBox={`${OUTCODE_LOGO_VIEWBOX.minX} ${OUTCODE_LOGO_VIEWBOX.minY} ${OUTCODE_LOGO_VIEWBOX.width} ${OUTCODE_LOGO_VIEWBOX.height}`}
                  initial={{
                    opacity: 0,
                    scale: 0.22,
                    x: arm.fromX,
                    y: arm.fromY,
                    rotateX: arm.fromRotateX,
                    rotateY: arm.fromRotateY,
                    rotateZ: -20,
                  }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    x: 0,
                    y: 0,
                    rotateX: 0,
                    rotateY: 0,
                    rotateZ: 0,
                  }}
                  transition={{
                    duration: 0.44,
                    delay: arm.delaySec,
                    ease: PRECISION_EASE,
                  }}
                >
                  <defs>
                    <clipPath id={`${maskId}-${arm.id}`}>
                      <polygon points={arm.clipPoints} />
                    </clipPath>
                  </defs>
                  <path
                    d={OUTCODE_SYMBOL_PATHS.asterisk}
                    className="singularity-accent-fill"
                    clipPath={`url(#${maskId}-${arm.id})`}
                  />
                </motion.svg>
              ))}

              {/* Crisp unified asterisk lock layer eliminates any subpixel seam between arm clips */}
              <motion.svg
                className="singularity-layer-svg"
                viewBox={`${OUTCODE_LOGO_VIEWBOX.minX} ${OUTCODE_LOGO_VIEWBOX.minY} ${OUTCODE_LOGO_VIEWBOX.width} ${OUTCODE_LOGO_VIEWBOX.height}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.14, delay: 0.36, ease: "easeOut" }}
              >
                <path d={OUTCODE_SYMBOL_PATHS.asterisk} className="singularity-accent-fill" />
              </motion.svg>

              {/* Top-Right Angled Bracket */}
              <motion.svg
                className="singularity-layer-svg"
                viewBox={`${OUTCODE_LOGO_VIEWBOX.minX} ${OUTCODE_LOGO_VIEWBOX.minY} ${OUTCODE_LOGO_VIEWBOX.width} ${OUTCODE_LOGO_VIEWBOX.height}`}
                initial={{
                  opacity: 0,
                  scale: 0.4,
                  x: 38,
                  y: -30,
                  rotateX: -48,
                  rotateY: 38,
                }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  x: 0,
                  y: 0,
                  rotateX: 0,
                  rotateY: 0,
                }}
                transition={{ duration: 0.44, delay: 0.12, ease: PRECISION_EASE }}
              >
                <path d={OUTCODE_SYMBOL_PATHS.topBracket} className="singularity-brand-ink-fill" />
              </motion.svg>

              {/* Bottom-Left Angled Bracket */}
              <motion.svg
                className="singularity-layer-svg"
                viewBox={`${OUTCODE_LOGO_VIEWBOX.minX} ${OUTCODE_LOGO_VIEWBOX.minY} ${OUTCODE_LOGO_VIEWBOX.width} ${OUTCODE_LOGO_VIEWBOX.height}`}
                initial={{
                  opacity: 0,
                  scale: 0.4,
                  x: -38,
                  y: 30,
                  rotateX: 48,
                  rotateY: -38,
                }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  x: 0,
                  y: 0,
                  rotateX: 0,
                  rotateY: 0,
                }}
                transition={{ duration: 0.44, delay: 0.16, ease: PRECISION_EASE }}
              >
                <path
                  d={OUTCODE_SYMBOL_PATHS.bottomBracket}
                  className="singularity-brand-ink-fill"
                />
              </motion.svg>
            </motion.div>
          )}

          {/* Stage 5 — Kinetic Wordmark (2450–3200ms, settling ~3020ms for ~180ms visual emphasis beat) */}
          {showWordmark && (
            <div className="singularity-wordmark-plane">
              {OUTCODE_WORDMARK_GLYPHS.map((glyph) => (
                <motion.div
                  key={glyph.id}
                  className="singularity-glyph-fill"
                  style={{ clipPath: glyph.clipPath }}
                  initial={{
                    opacity: 0,
                    x: glyph.fromX,
                    y: 12,
                    rotateY: glyph.fromRotateY,
                    scale: 0.92,
                  }}
                  animate={{
                    opacity: 1,
                    x: 0,
                    y: 0,
                    rotateY: 0,
                    scale: 1,
                  }}
                  transition={{
                    duration: 0.36,
                    delay: 0.05 + glyph.rank * 0.065,
                    ease: PRECISION_EASE,
                  }}
                />
              ))}

              {/* Exact cherry speed-bar, three slanted trailing dashes, and signature period */}
              <svg
                className="singularity-layer-svg"
                viewBox={`${OUTCODE_LOGO_VIEWBOX.minX} ${OUTCODE_LOGO_VIEWBOX.minY} ${OUTCODE_LOGO_VIEWBOX.width} ${OUTCODE_LOGO_VIEWBOX.height}`}
              >
                <motion.polygon
                  points={OUTCODE_ACCENTS.underlineBar}
                  className="singularity-accent-fill"
                  style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }}
                  initial={{ scaleX: 0, opacity: 0.2 }}
                  animate={{ scaleX: 1, opacity: 1 }}
                  transition={{ duration: 0.34, delay: 0.15, ease: PRECISION_EASE }}
                />
                {OUTCODE_ACCENTS.dashes.map((points, index) => (
                  <motion.polygon
                    key={points}
                    points={points}
                    className="singularity-accent-fill"
                    style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
                    initial={{ opacity: 0, x: -14, scale: 0.6 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    transition={{
                      duration: 0.2,
                      delay: 0.38 + index * 0.045,
                      ease: PRECISION_EASE,
                    }}
                  />
                ))}
                <motion.circle
                  cx={OUTCODE_ACCENTS.period.cx}
                  cy={OUTCODE_ACCENTS.period.cy}
                  r={OUTCODE_ACCENTS.period.r}
                  className="singularity-accent-fill"
                  style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.24, delay: 0.39, ease: PRECISION_EASE }}
                />
              </svg>
            </div>
          )}
        </motion.div>
      </div>

      {/* Keyboard / screen-reader escape hatch (invisible unless keyboard-focused) */}
      <button
        type="button"
        className="singularity-skip"
        onClick={finishIntro}
        aria-label="Skip intro animation"
      >
        Skip intro
      </button>
    </div>
  );
}
