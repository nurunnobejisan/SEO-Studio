"use client";

import * as React from "react";
import { useReducedMotion } from "motion/react";

/**
 * Lazy-loaded Lenis smooth scrolling wrapper for showcase/landing pages.
 * Automatically disabled when `prefers-reduced-motion: reduce` is active.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const prefersReduced = useReducedMotion();

  React.useEffect(() => {
    if (prefersReduced || typeof window === "undefined") return;
    let rafId = 0;
    let destroyed = false;
    let instance: { raf: (t: number) => void; destroy: () => void } | null = null;

    void import("lenis").then(({ default: Lenis }) => {
      if (destroyed) return;
      const lenis = new Lenis({
        duration: 1.05,
        smoothWheel: true,
        touchMultiplier: 1.4,
      });
      instance = lenis;
      const tick = (time: number) => {
        if (destroyed) return;
        lenis.raf(time);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    });

    return () => {
      destroyed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      instance?.destroy();
    };
  }, [prefersReduced]);

  return <>{children}</>;
}
