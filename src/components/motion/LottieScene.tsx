"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import type { LottieHandle, LottieLightProps } from "lottie-react";
import { cn } from "@/lib/utils";

const LottiePlayer = dynamic<LottieLightProps>(
  () => import("lottie-react").then((m) => m.LottieLight),
  { ssr: false },
);

/**
 * Compact (<3 KB) vector Lottie animations with normalized RGB color arrays
 * (no raw hex strings) for empty states and audit check verification.
 */
const EMPTY_RADAR_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "EmptyAuditRadar",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "OuterRing",
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [45] },
            { t: 45, s: [18] },
            { t: 90, s: [45] },
          ],
        },
        s: {
          a: 1,
          k: [
            { t: 0, s: [76, 76, 100] },
            { t: 45, s: [104, 104, 100] },
            { t: 90, s: [76, 76, 100] },
          ],
        },
        p: { a: 0, k: [60, 60, 0] },
        a: { a: 0, k: [0, 0, 0] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        {
          ty: "el",
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [88, 88] },
          nm: "Ellipse",
        },
        {
          ty: "st",
          c: { a: 0, k: [0.557, 0.776, 0.071, 1] },
          o: { a: 0, k: 100 },
          w: { a: 0, k: 3 },
          nm: "Stroke",
        },
      ],
      ip: 0,
      op: 90,
      st: 0,
    },
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: "InnerCheck",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        s: {
          a: 1,
          k: [
            { t: 0, s: [94, 94, 100] },
            { t: 45, s: [100, 100, 100] },
            { t: 90, s: [94, 94, 100] },
          ],
        },
        p: { a: 0, k: [60, 60, 0] },
        a: { a: 0, k: [0, 0, 0] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        {
          ty: "el",
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [52, 52] },
          nm: "CoreCircle",
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.557, 0.776, 0.071, 0.14] },
          o: { a: 0, k: 100 },
          nm: "CoreFill",
        },
        {
          ty: "sh",
          ks: {
            a: 0,
            k: {
              i: [[0, 0], [0, 0], [0, 0]],
              o: [[0, 0], [0, 0], [0, 0]],
              v: [[-11, 1], [-3, 9], [12, -8]],
              c: false,
            },
          },
          nm: "CheckPath",
        },
        {
          ty: "st",
          c: { a: 0, k: [0.082, 0.604, 0.282, 1] },
          o: { a: 0, k: 100 },
          w: { a: 0, k: 4 },
          lc: 2,
          lj: 2,
          nm: "CheckStroke",
        },
      ],
      ip: 0,
      op: 90,
      st: 0,
    },
  ],
};

const SEARCH_EMPTY_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "SearchEmptyOrbit",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "Lens",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [56, 56, 0] },
            { t: 45, s: [64, 52, 0] },
            { t: 90, s: [56, 56, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        {
          ty: "el",
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [42, 42] },
          nm: "Glass",
        },
        {
          ty: "st",
          c: { a: 0, k: [0.055, 0.647, 0.914, 1] },
          o: { a: 0, k: 100 },
          w: { a: 0, k: 3.5 },
          nm: "GlassStroke",
        },
        {
          ty: "sh",
          ks: {
            a: 0,
            k: {
              i: [[0, 0], [0, 0]],
              o: [[0, 0], [0, 0]],
              v: [[14, 14], [26, 26]],
              c: false,
            },
          },
          nm: "Handle",
        },
        {
          ty: "st",
          c: { a: 0, k: [0.557, 0.776, 0.071, 1] },
          o: { a: 0, k: 100 },
          w: { a: 0, k: 4 },
          lc: 2,
          nm: "HandleStroke",
        },
      ],
      ip: 0,
      op: 90,
      st: 0,
    },
  ],
};

const RADAR_SCAN_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "RadarScanOrbit",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "OrbitDot",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [0] },
            { t: 90, s: [360] },
          ],
        },
        p: { a: 0, k: [60, 60, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, -34] }, s: { a: 0, k: [12, 12] } },
        { ty: "fl", c: { a: 0, k: [0.024, 0.714, 0.831, 1] } },
      ],
    },
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: "PulseRing",
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [80] },
            { t: 60, s: [18] },
            { t: 90, s: [0] },
          ],
        },
        s: {
          a: 1,
          k: [
            { t: 0, s: [42, 42, 100] },
            { t: 90, s: [112, 112, 100] },
          ],
        },
        p: { a: 0, k: [60, 60, 0] },
        a: { a: 0, k: [0, 0, 0] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [88, 88] } },
        { ty: "st", c: { a: 0, k: [0.557, 0.776, 0.071, 1] }, w: { a: 0, k: 4 } },
      ],
    },
  ],
};

const NEURAL_WAVE_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "NeuralWavePulse",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "WaveA",
      sr: 1,
      ks: {
        o: { a: 0, k: 95 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [32, 62, 0] },
            { t: 45, s: [32, 40, 0] },
            { t: 90, s: [32, 62, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [16, 16] } },
        { ty: "fl", c: { a: 0, k: [0.557, 0.776, 0.071, 1] } },
      ],
    },
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: "WaveB",
      sr: 1,
      ks: {
        o: { a: 0, k: 95 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [60, 42, 0] },
            { t: 45, s: [60, 74, 0] },
            { t: 90, s: [60, 42, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [18, 18] } },
        { ty: "fl", c: { a: 0, k: [0.024, 0.714, 0.831, 1] } },
      ],
    },
    {
      ddd: 0,
      ind: 3,
      ty: 4,
      nm: "WaveC",
      sr: 1,
      ks: {
        o: { a: 0, k: 95 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [88, 66, 0] },
            { t: 45, s: [88, 42, 0] },
            { t: 90, s: [88, 66, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [16, 16] } },
        { ty: "fl", c: { a: 0, k: [0.086, 0.639, 0.29, 1] } },
      ],
    },
  ],
};

export type LottieSceneVariant =
  | "empty-passed"
  | "empty-search"
  | "radar-scan"
  | "neural-wave";

/**
 * Lazy-loaded vector Lottie illustration with IntersectionObserver pause
 * off-screen and reduced-motion support.
 */
export function LottieScene({
  variant = "empty-passed",
  size = 88,
  className,
}: {
  variant?: LottieSceneVariant;
  size?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const lottieRef = React.useRef<LottieHandle | null>(null);
  const [inView, setInView] = React.useState(true);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!lottieRef.current) return;
    if (prefersReduced || !inView) {
      lottieRef.current.pause();
    } else {
      lottieRef.current.play();
    }
  }, [inView, prefersReduced]);

  const animationData =
    variant === "empty-search"
      ? SEARCH_EMPTY_LOTTIE
      : variant === "radar-scan"
        ? RADAR_SCAN_LOTTIE
        : variant === "neural-wave"
          ? NEURAL_WAVE_LOTTIE
          : EMPTY_RADAR_LOTTIE;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn("mx-auto flex items-center justify-center", className)}
    >
      <LottiePlayer
        lottieRef={lottieRef}
        src={animationData}
        loop={!prefersReduced}
        autoplay={!prefersReduced && inView}
        style={{ width: size, height: size }}
      />
    </div>
  );
}
