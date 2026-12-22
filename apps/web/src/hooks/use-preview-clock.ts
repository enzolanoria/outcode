import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import { matchTimeline } from "@/config/match-preview";

export function usePreviewClock() {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setPaused(reducedMotion.matches);
      if (reducedMotion.matches) setElapsed(matchTimeline.reducedMotionFrame);
    };
    sync();
    reducedMotion.addEventListener("change", sync);
    return () => reducedMotion.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!visible || paused) return;
    let timer: number | undefined;
    function update() {
      window.clearInterval(timer);
      if (document.hidden) return;
      let previous = performance.now();
      timer = window.setInterval(() => {
        const now = performance.now();
        const delta = now - previous;
        previous = now;
        setElapsed((time) => (time + delta) % matchTimeline.duration);
      }, 80);
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [visible, paused]);
  return { ref, elapsed, paused, toggle: () => setPaused((value) => !value) };
}
