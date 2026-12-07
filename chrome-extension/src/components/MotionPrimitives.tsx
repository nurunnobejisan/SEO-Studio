import React, { useEffect, useRef, useState } from "react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { LottieLight, type LottieHandle } from "lottie-react";

export const EXT_SPRING = {
  type: "spring" as const,
  stiffness: 320,
  damping: 28,
  mass: 0.85,
};

export const EXT_REVEAL_EASE = [0.22, 1, 0.36, 1] as const;

export function ExtMotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/**
 * Compact (<4KB) vector Lottie loops with normalized RGB arrays for MV3 CSP safety.
 */
const RADAR_SCAN_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "RadarScanLoop",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "ExpandingPulseRing",
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [85] },
            { t: 60, s: [12] },
            { t: 90, s: [0] },
          ],
        },
        s: {
          a: 1,
          k: [
            { t: 0, s: [42, 42, 100] },
            { t: 90, s: [115, 115, 100] },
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
        },
        {
          ty: "st",
          c: { a: 0, k: [0.06, 0.72, 0.51, 1] },
          w: { a: 0, k: 4 },
        },
      ],
    },
    {
      ddd: 0,
      ind: 2,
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
        {
          ty: "el",
          p: { a: 0, k: [0, -34] },
          s: { a: 0, k: [12, 12] },
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.02, 0.71, 0.83, 1] },
        },
      ],
    },
    {
      ddd: 0,
      ind: 3,
      ty: 4,
      nm: "InnerCore",
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [100] },
            { t: 45, s: [60] },
            { t: 90, s: [100] },
          ],
        },
        s: {
          a: 1,
          k: [
            { t: 0, s: [88, 88, 100] },
            { t: 45, s: [110, 110, 100] },
            { t: 90, s: [88, 88, 100] },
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
          s: { a: 0, k: [28, 28] },
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.06, 0.72, 0.51, 1] },
        },
      ],
    },
  ],
};

const NEURAL_PULSE_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "NeuralWave",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "NodeA",
      sr: 1,
      ks: {
        o: { a: 0, k: 95 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [32, 60, 0] },
            { t: 45, s: [32, 42, 0] },
            { t: 90, s: [32, 60, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [16, 16] } },
        { ty: "fl", c: { a: 0, k: [0.06, 0.72, 0.51, 1] } },
      ],
    },
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: "NodeB",
      sr: 1,
      ks: {
        o: { a: 0, k: 95 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [60, 44, 0] },
            { t: 45, s: [60, 74, 0] },
            { t: 90, s: [60, 44, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [18, 18] } },
        { ty: "fl", c: { a: 0, k: [0.02, 0.71, 0.83, 1] } },
      ],
    },
    {
      ddd: 0,
      ind: 3,
      ty: 4,
      nm: "NodeC",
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
        { ty: "fl", c: { a: 0, k: [0.39, 0.4, 0.95, 1] } },
      ],
    },
  ],
};

const OPTIMAL_CHECK_LOTTIE: Record<string, unknown> = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 120,
  h: 120,
  nm: "OptimalCheckRing",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "CheckRing",
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [60] },
            { t: 45, s: [100] },
            { t: 90, s: [60] },
          ],
        },
        r: {
          a: 1,
          k: [
            { t: 0, s: [0] },
            { t: 90, s: [360] },
          ],
        },
        s: { a: 0, k: [100, 100, 100] },
        p: { a: 0, k: [60, 60, 0] },
        a: { a: 0, k: [0, 0, 0] },
      },
      shapes: [
        { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [80, 80] } },
        { ty: "st", c: { a: 0, k: [0.06, 0.72, 0.51, 1] }, w: { a: 0, k: 5 } },
      ],
    },
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: "CheckMark",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        s: {
          a: 1,
          k: [
            { t: 0, s: [92, 92, 100] },
            { t: 45, s: [106, 106, 100] },
            { t: 90, s: [92, 92, 100] },
          ],
        },
        p: { a: 0, k: [60, 60, 0] },
        a: { a: 0, k: [0, 0, 0] },
        r: { a: 0, k: 0 },
      },
      shapes: [
        {
          ty: "sh",
          ks: {
            a: 0,
            k: {
              i: [
                [0, 0],
                [0, 0],
                [0, 0],
              ],
              o: [
                [0, 0],
                [0, 0],
                [0, 0],
              ],
              v: [
                [-18, 2],
                [-5, 15],
                [20, -14],
              ],
              c: false,
            },
          },
        },
        {
          ty: "st",
          c: { a: 0, k: [0.2, 0.83, 0.6, 1] },
          w: { a: 0, k: 7 },
          lc: 2,
          lj: 2,
        },
      ],
    },
  ],
};

export type ExtLottieVariant = "radar-scan" | "neural-pulse" | "optimal-check";

export function ExtLottieScene({
  variant = "radar-scan",
  size = 48,
  className = "",
}: {
  variant?: ExtLottieVariant;
  size?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lottieRef = useRef<LottieHandle | null>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!lottieRef.current) return;
    if (prefersReduced || !inView) {
      lottieRef.current.pause();
    } else {
      lottieRef.current.play();
    }
  }, [inView, prefersReduced]);

  const data =
    variant === "neural-pulse"
      ? NEURAL_PULSE_LOTTIE
      : variant === "optimal-check"
      ? OPTIMAL_CHECK_LOTTIE
      : RADAR_SCAN_LOTTIE;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <LottieLight
        lottieRef={lottieRef}
        src={data}
        loop={!prefersReduced}
        autoplay={!prefersReduced && inView}
        style={{ width: size, height: size }}
      />
    </div>
  );
}

/**
 * Multi-ring animated orbital scanner visual ("GIF-like" continuous telemetry).
 */
export function LiveTelemetryOrb({
  score,
  scanning = false,
  size = 84,
}: {
  score: number;
  scanning?: boolean;
  size?: number;
}) {
  const prefersReduced = useReducedMotion();
  const toneColor =
    score >= 90 ? "#10b981" : score >= 70 ? "#f59e0b" : "#f43f5e";

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Glowing backdrop pulse */}
      <motion.div
        className="absolute inset-1 rounded-full blur-md"
        style={{ backgroundColor: toneColor }}
        animate={
          prefersReduced
            ? { opacity: 0.18 }
            : { opacity: [0.14, 0.34, 0.14], scale: [0.92, 1.06, 0.92] }
        }
        transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Outer dashed counter-rotating orbit */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 h-full w-full ext-radar-counter"
      >
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          stroke={toneColor}
          strokeOpacity="0.28"
          strokeWidth="1.25"
          strokeDasharray="6 5"
        />
        <circle cx="50" cy="4" r="2.5" fill="#22d3ee" />
      </svg>

      {/* Inner rotating radar sweep ring */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 h-full w-full ext-radar-spin"
        style={{ animationDuration: scanning ? "1.6s" : "5.5s" }}
      >
        <circle
          cx="50"
          cy="50"
          r="38"
          fill="none"
          stroke={toneColor}
          strokeOpacity="0.45"
          strokeWidth="1.75"
          strokeDasharray="48 190"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

/**
 * Animated signal equalizer bars simulating continuous telemetry heartbeat.
 */
export function TelemetryWave({ active = true }: { active?: boolean }) {
  const bars = [0, 0.18, 0.34, 0.52, 0.25];
  return (
    <span className="inline-flex h-3.5 items-end gap-[2px]" aria-hidden="true">
      {bars.map((delay, idx) => (
        <span
          key={idx}
          className={`w-[2px] rounded-full bg-emerald-400 ${
            active ? "ext-wave-bar" : "opacity-40"
          }`}
          style={{
            height: `${55 + ((idx * 23) % 45)}%`,
            animationDelay: `${delay}s`,
          }}
        />
      ))}
    </span>
  );
}

export function ExtCountUp({
  value,
  duration = 0.65,
  className = "",
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      return;
    }
    const startVal = display;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / (duration * 1000));
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + (value - startVal) * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, prefersReduced]);

  return <span className={`nums ${className}`}>{display}</span>;
}

export function ExtSpotlight({
  children,
  className = "",
  color = "16, 185, 129",
}: {
  children: React.ReactNode;
  className?: string;
  color?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [pos, setPos] = useState({ x: 50, y: 50, active: false });

  return (
    <div
      onPointerMove={(e) => {
        if (prefersReduced || e.pointerType !== "mouse") return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        setPos({
          x: ((e.clientX - rect.left) / rect.width) * 100,
          y: ((e.clientY - rect.top) / rect.height) * 100,
          active: true,
        });
      }}
      onPointerLeave={() => setPos((p) => ({ ...p, active: false }))}
      className={`relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: pos.active && !prefersReduced ? 1 : 0,
          background: `radial-gradient(220px circle at ${pos.x}% ${pos.y}%, rgba(${color}, 0.16), transparent 72%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function ExtReveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, delay, ease: EXT_REVEAL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ExtStagger({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: { opacity: 0 },
        visible: {
          opacity: 1,
          transition: { staggerChildren: prefersReduced ? 0 : 0.05 },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ExtStaggerItem({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      variants={{
        hidden: prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.3, ease: EXT_REVEAL_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
