"use client";
import { motion } from "motion/react";

export function CommitGraph({ closing = false }: { closing?: boolean }) {
  return (
    <motion.svg
      className={closing ? "commit-graph closing-graph" : "commit-graph"}
      viewBox="0 0 1000 64"
      preserveAspectRatio="none"
      aria-hidden="true"
      onViewportEnter={(entry) => entry?.target.classList.add("drawn")}
      viewport={{ once: true }}
    >
      {[
        "M0 12H1000",
        "M80 12C134 12 108 52 168 52H395C440 52 420 12 470 12M576 12C630 12 606 52 660 52H825C880 52 864 12 914 12",
      ].map((d, i) => (
        <motion.path
          key={i}
          d={d}
          fill="none"
          stroke={i ? "var(--color-accent)" : "var(--color-border)"}
          strokeWidth="2"
          initial={false}
          whileInView={{ pathLength: [0, 1] }}
          transition={{ duration: 0.68, delay: i * 0.08 }}
          viewport={{ once: true }}
        />
      ))}
      {[190, 354, 720, 808].map((x) => (
        <circle
          key={x}
          cx={x}
          cy="52"
          r="5"
          stroke="var(--color-accent)"
          strokeWidth="2"
          fill="var(--color-base)"
        />
      ))}
    </motion.svg>
  );
}
