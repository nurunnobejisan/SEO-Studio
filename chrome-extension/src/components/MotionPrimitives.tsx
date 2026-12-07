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

const PARTICLE_SEEDS = [
  { left: "12%", top: "18%", size: 3, dur: 6.2, dx: 12, dy: -16 },
  { left: "28%", top: "68%", size: 2.5, dur: 7.4, dx: -14, dy: -20 },
  { left: "46%", top: "24%", size: 3.5, dur: 5.8, dx: 16, dy: 14 },
  { left: "64%", top: "74%", size: 2.5, dur: 6.9, dx: -10, dy: -18 },
  { left: "82%", top: "22%", size: 3, dur: 8.1, dx: -16, dy: 12 },
  { left: "90%", top: "58%", size: 2.5, dur: 6.5, dx: 10, dy: -14 },
  { left: "19%", top: "44%", size: 2, dur: 7.8, dx: 14, dy: 10 },
  { left: "73%", top: "41%", size: 2.5, dur: 5.5, dx: -12, dy: -12 },
] as const;

/**
 * Ambient low-contrast drifting luminescent particle layer inside .ext-atmosphere.
 */
export function FloatingParticleField() {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {PARTICLE_SEEDS.map((p, idx) => (
        <motion.span
          key={idx}
          className="absolute rounded-full bg-gradient-to-br from-emerald-400/50 to-cyan-400/50 blur-[0.5px]"
          style={{
            left: p.left,
            top: p.top,
            width: p.size,
            height: p.size,
          }}
          animate={{
            x: [0, p.dx, 0],
            y: [0, p.dy, 0],
            opacity: [0.18, 0.72, 0.18],
            scale: [0.9, 1.35, 0.9],
          }}
          transition={{
            duration: p.dur,
            repeat: Infinity,
            ease: "easeInOut",
            delay: idx * 0.45,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Diagonal glowing laser sweep overlay shown during live DOM extraction or audit runs.
 */
export function ScanBeamPass({ active }: { active: boolean }) {
  const prefersReduced = useReducedMotion();
  if (!active || prefersReduced) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-inherit"
    >
      <div className="ext-laser-beam h-full w-24 bg-gradient-to-r from-transparent via-emerald-400/20 to-transparent blur-sm" />
    </div>
  );
}

/**
 * 4-layer concentric animated orbital dial + sweeping SVG arc gauge.
 */
export function ComplexRingGauge({
  score,
  size = 94,
  scanning = false,
  gradeColor,
}: {
  score: number;
  size?: number;
  scanning?: boolean;
  gradeColor?: string;
}) {
  const prefersReduced = useReducedMotion();
  const safeScore = Math.min(100, Math.max(0, Math.round(score)));
  const toneColor =
    gradeColor ||
    (safeScore >= 90 ? "#10b981" : safeScore >= 70 ? "#f59e0b" : "#f43f5e");
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (safeScore / 100) * circumference;

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      {/* Layer 1: Breathing outer aura */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-1 rounded-full blur-md"
        style={{ backgroundColor: toneColor }}
        animate={
          prefersReduced
            ? { opacity: 0.16 }
            : { opacity: [0.14, 0.36, 0.14], scale: [0.92, 1.07, 0.92] }
        }
        transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Layer 2: Counter-rotating outer dial with calibrated tick marks */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 h-full w-full ext-radar-counter"
        aria-hidden="true"
      >
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          stroke={toneColor}
          strokeOpacity="0.28"
          strokeWidth="1.5"
          strokeDasharray="2 5.2"
        />
        <circle cx="50" cy="4" r="2.6" fill="#22d3ee" />
        <circle cx="50" cy="96" r="2" fill={toneColor} />
      </svg>

      {/* Layer 3: Fast rotating sweep arc */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 h-full w-full ext-radar-spin"
        style={{ animationDuration: scanning ? "1.35s" : "5s" }}
        aria-hidden="true"
      >
        <circle
          cx="50"
          cy="50"
          r="41"
          fill="none"
          stroke="#22d3ee"
          strokeOpacity="0.48"
          strokeWidth="1.6"
          strokeDasharray="42 216"
          strokeLinecap="round"
        />
      </svg>

      {/* Layer 4: Inner sweeping value progress arc */}
      <svg className="relative z-10 h-[82%] w-[82%] -rotate-90" viewBox="0 0 96 96">
        <circle
          cx="48"
          cy="48"
          r={radius}
          stroke="rgba(255,255,255,0.09)"
          strokeWidth="6.5"
          fill="transparent"
        />
        <motion.circle
          cx="48"
          cy="48"
          r={radius}
          stroke={scanning ? "#22d3ee" : toneColor}
          strokeWidth="6.5"
          strokeDasharray={circumference}
          initial={prefersReduced ? false : { strokeDashoffset: circumference }}
          animate={{
            strokeDashoffset: scanning ? circumference * 0.3 : strokeOffset,
          }}
          transition={{ duration: 0.95, ease: EXT_REVEAL_EASE }}
          strokeLinecap="round"
          fill="transparent"
        />
      </svg>

      {/* Center Readout */}
      <div className="pointer-events-none absolute z-20 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-base font-black text-white nums">
          {scanning ? "--" : <ExtCountUp value={safeScore} />}
        </span>
        <span className="text-[8px] font-bold tracking-wider text-slate-400 uppercase">
          SCORE
        </span>
      </div>
    </div>
  );
}

/**
 * Multi-node animated neural signal pipeline visualizing DOM -> Pixel -> Schema -> GEO flow.
 */
export function QuantumConstellationBanner({
  titleLen,
  schemasCount,
  geoScore,
  isScanning = false,
}: {
  titleLen: number;
  schemasCount: number;
  geoScore: number;
  isScanning?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const nodes = [
    { id: "dom", label: "DOM", metric: `${titleLen}c`, color: "#38bdf8", x: 36 },
    { id: "px", label: "SERP px", metric: "580", color: "#10b981", x: 112 },
    { id: "sch", label: "JSON-LD", metric: `${schemasCount}`, color: "#a855f7", x: 188 },
    { id: "geo", label: "GEO AI", metric: `${geoScore}%`, color: "#22d3ee", x: 264 },
  ];

  return (
    <ExtSpotlight className="ext-glass rounded-xl p-3 text-[#FAFAFA]">
      <div className="mb-1.5 flex items-center justify-between text-[10px]">
        <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-300">
          <ExtLottieScene variant="neural-pulse" size={20} />
          <span>Live Neural Pipeline Telemetry</span>
        </div>
        <div className="flex items-center gap-1.5 text-[9px] font-semibold text-emerald-300">
          <TelemetryWave active />
          <span>{isScanning ? "STREAMING" : "LOCKED"}</span>
        </div>
      </div>

      <svg viewBox="0 0 300 62" className="h-14 w-full overflow-visible" aria-hidden="true">
        {/* Connecting spline conduits */}
        <path
          d="M 36 30 C 66 12, 82 48, 112 30 C 142 12, 158 48, 188 30 C 218 12, 234 48, 264 30"
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="1.5"
        />
        <path
          d="M 36 30 C 66 12, 82 48, 112 30 C 142 12, 158 48, 188 30 C 218 12, 234 48, 264 30"
          fill="none"
          stroke="url(#extWireGrad)"
          strokeWidth="2"
          strokeDasharray="10 26"
          className="ext-wire-flow"
        />

        <defs>
          <linearGradient id="extWireGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="50%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>

        {/* Animated traveling signal packet */}
        {!prefersReduced && (
          <motion.circle
            r="3.2"
            fill="#22d3ee"
            animate={{
              cx: [36, 74, 112, 150, 188, 226, 264],
              cy: [30, 21, 30, 39, 30, 21, 30],
              opacity: [0.3, 1, 1, 1, 1, 1, 0.3],
            }}
            transition={{
              duration: 2.4,
              repeat: Infinity,
              ease: "linear",
            }}
          />
        )}

        {nodes.map((node, idx) => (
          <g key={node.id} transform={`translate(${node.x}, 30)`}>
            {!prefersReduced && (
              <motion.circle
                r="14"
                fill="none"
                stroke={node.color}
                strokeOpacity="0.35"
                strokeWidth="1"
                animate={{ scale: [0.85, 1.18, 0.85], opacity: [0.2, 0.65, 0.2] }}
                transition={{
                  duration: 2.2,
                  delay: idx * 0.35,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              />
            )}
            <circle
              r="9.5"
              fill="#09090d"
              stroke={node.color}
              strokeWidth="1.6"
            />
            <text
              y="2.5"
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="7"
              fontWeight="700"
              className="font-mono"
            >
              {node.metric}
            </text>
            <text
              y="22"
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="7.5"
              fontWeight="600"
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>
    </ExtSpotlight>
  );
}

