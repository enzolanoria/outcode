"use client";

import { useEffect, useRef, useState } from "react";
import { Container, Eyebrow } from "@/components/ui/primitives";

const VISIT_SESSION_ID_KEY = "outcode-visit-session-id";
const VISIT_RECORDED_KEY = "outcode-visit-recorded";
const COUNT_UP_DURATION_MS = 900;

const numberFormatter = new Intl.NumberFormat("en-US");

function generateAnonymousSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

function getOrCreateTabVisitSession(): { sessionId: string; alreadyRecorded: boolean } {
  try {
    let sessionId = window.sessionStorage.getItem(VISIT_SESSION_ID_KEY);
    if (!sessionId || !/^[a-zA-Z0-9_-]{16,64}$/.test(sessionId)) {
      sessionId = generateAnonymousSessionId();
      window.sessionStorage.setItem(VISIT_SESSION_ID_KEY, sessionId);
    }
    const alreadyRecorded = window.sessionStorage.getItem(VISIT_RECORDED_KEY) === "1";
    return { sessionId, alreadyRecorded };
  } catch {
    return { sessionId: generateAnonymousSessionId(), alreadyRecorded: false };
  }
}

function markTabVisitRecorded() {
  try {
    window.sessionStorage.setItem(VISIT_RECORDED_KEY, "1");
  } catch {
    // Ignore restricted sessionStorage errors.
  }
}

export function VisitorCounter({ initialTotalVisits }: { initialTotalVisits: number | null }) {
  const [totalVisits, setTotalVisits] = useState<number | null>(initialTotalVisits);
  const [displayVisits, setDisplayVisits] = useState<number>(initialTotalVisits ?? 0);
  const [inView, setInView] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const hasAnimatedRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  // Record at most one landing-page visit per browser tab session.
  useEffect(() => {
    const controller = new AbortController();
    const { sessionId, alreadyRecorded } = getOrCreateTabVisitSession();

    async function syncVisitCount() {
      try {
        if (!alreadyRecorded) {
          const response = await fetch("/api/analytics/visits", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId, path: "/" }),
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) return;
          const payload = (await response.json()) as {
            status?: string;
            totalVisits?: unknown;
          };
          if (payload.status === "ok" && typeof payload.totalVisits === "number") {
            markTabVisitRecorded();
            setTotalVisits(payload.totalVisits);
          }
          return;
        }

        if (initialTotalVisits === null) {
          const response = await fetch("/api/analytics/visits", {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) return;
          const payload = (await response.json()) as {
            status?: string;
            totalVisits?: unknown;
          };
          if (payload.status === "ok" && typeof payload.totalVisits === "number") {
            setTotalVisits(payload.totalVisits);
          }
        }
      } catch {
        // Keep the landing page completely unaffected if analytics fail or abort.
      }
    }

    void syncVisitCount();

    return () => {
      controller.abort();
    };
  }, [initialTotalVisits]);

  // Trigger count-up once when the section enters the viewport.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || inView) return;

    if (typeof IntersectionObserver === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Fallback when IntersectionObserver is unavailable.
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  // Animate strictly toward the real retrieved count; jump instantly for reduced motion.
  useEffect(() => {
    if (totalVisits === null) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!inView || reducedMotion || totalVisits === 0 || hasAnimatedRef.current) {
      setDisplayVisits(totalVisits);
      if (inView) hasAnimatedRef.current = true;
      return;
    }

    hasAnimatedRef.current = true;
    const target = totalVisits;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / COUNT_UP_DURATION_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayVisits(Math.round(target * eased));

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplayVisits(target);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [inView, totalVisits]);

  const formattedFinal = totalVisits !== null ? numberFormatter.format(totalVisits) : null;
  const formattedDisplay = totalVisits !== null ? numberFormatter.format(displayVisits) : "—";

  return (
    <section
      ref={sectionRef}
      className="visitor-section"
      aria-labelledby="visitor-community-heading"
    >
      <Container className="visitor-inner">
        <Eyebrow>
          <span id="visitor-community-heading">The Outcode Community</span>
        </Eyebrow>
        <p className="visitor-count" aria-live="off">
          <span className="visitor-count-value" aria-hidden="true">
            {formattedDisplay}
          </span>
          <span className="sr-only">
            {formattedFinal !== null
              ? `${formattedFinal} visits to Outcode and counting.`
              : "Live visit count is temporarily unavailable."}
          </span>
        </p>
        <p className="visitor-caption">
          {totalVisits !== null
            ? "Visits to Outcode and counting."
            : "Live visit count is temporarily unavailable."}
        </p>
        <p className="visitor-footnote">
          Cumulative browser-tab sessions recorded — not unique individuals.
        </p>
      </Container>
    </section>
  );
}
