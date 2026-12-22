"use client";
import { motion, MotionConfig } from "motion/react";

export function MotionSettings({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </MotionConfig>
  );
}

export function Reveal({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={"reveal " + className}
      initial={false}
      whileInView={{ opacity: [0, 1], y: [16, 0] }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.52 }}
    >
      {children}
    </motion.div>
  );
}
