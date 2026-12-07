"use client";

import * as React from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import {
  BUTTON_PRESS_SCALE,
  MAGNETIC_MAX_PULL_PX,
  MOTION_DURATIONS,
  MOTION_EASINGS,
  MOTION_SPRINGS,
  PAGE_TRANSITION,
  REVEAL_TRANSITION,
  STAGGER_CONFIG,
} from "@/lib/motion/config";
import { cn } from "@/lib/utils";

/**
 * Global Motion wrapper respecting OS reduced-motion preferences.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/**
 * Smooth count-up / numeric display with tabular figures.
 */
export function CountUp({
  value,
  suffix = "",
  prefix = "",
  durationMs = 460,
  className,
}: {
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = React.useState(value);
  const prevValueRef = React.useRef(value);

  React.useEffect(() => {
    const start = prevValueRef.current;
    const end = value;
    prevValueRef.current = end;
    if (prefersReduced || start === end) {
      setDisplay(end);
      return;
    }

    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs, prefersReduced]);

  return (
    <span className={cn("nums", className)}>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

/** Backwards-compatible alias for `CountUp`. */
export const AnimatedNumber = CountUp;

/**
 * Rolling numeric pill/label for filter result counts.
 */
export function RollingNumber({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <span className={cn("nums relative inline-flex overflow-hidden align-baseline", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.reveal }}
          className="inline-block"
        >
          {value.toLocaleString()}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Transform-and-opacity reveal primitive for sections, headers, and cards.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 10,
  once = true,
  inView = false,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  once?: boolean;
  inView?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const [settled, setSettled] = React.useState(false);

  const initial = prefersReduced ? { opacity: 0 } : { opacity: 0, y };
  const target = prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 };

  if (inView) {
    return (
      <motion.div
        initial={initial}
        whileInView={target}
        viewport={{ once, amount: 0.15 }}
        transition={{ ...REVEAL_TRANSITION, delay }}
        onAnimationComplete={() => setSettled(true)}
        style={settled || prefersReduced ? undefined : { willChange: "transform, opacity" }}
        className={className}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={initial}
      animate={target}
      transition={{ ...REVEAL_TRANSITION, delay }}
      onAnimationComplete={() => setSettled(true)}
      style={settled || prefersReduced ? undefined : { willChange: "transform, opacity" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Backwards-compatible alias for `Reveal`. */
export const FadeSlide = Reveal;

/**
 * Staggered list container (40-70ms step, capped at 12 items to avoid lag).
 */
export function Stagger({
  children,
  className,
  step = STAGGER_CONFIG.step,
}: {
  children: React.ReactNode;
  className?: string;
  step?: number;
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
          transition: {
            staggerChildren: prefersReduced ? 0 : step,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  index = 0,
  className,
}: {
  children: React.ReactNode;
  index?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const capped = index >= STAGGER_CONFIG.maxItems;
  return (
    <motion.div
      variants={{
        hidden: prefersReduced || capped ? { opacity: 0 } : { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: capped ? { duration: MOTION_DURATIONS.micro } : REVEAL_TRANSITION,
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Magnetic hover wrapper for primary interactive triggers (max 6px pull, desktop only).
 */
export function Magnetic({
  children,
  className,
  strength = MAGNETIC_MAX_PULL_PX,
  disabled = false,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
  disabled?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const ref = React.useRef<HTMLDivElement | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, MOTION_SPRINGS.interactive);
  const y = useSpring(rawY, MOTION_SPRINGS.interactive);

  const clampedPull = Math.min(MAGNETIC_MAX_PULL_PX, Math.max(0, strength));

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || prefersReduced || event.pointerType !== "mouse" || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const relY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    rawX.set(relX * clampedPull);
    rawY.set(relY * clampedPull);
  };

  const onPointerLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  if (prefersReduced || disabled) {
    return <div className={cn("inline-flex", className)}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      whileTap={{ scale: BUTTON_PRESS_SCALE }}
      transition={MOTION_SPRINGS.interactive}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={cn("inline-flex", className)}
    >
      {children}
    </motion.div>
  );
}

/**
 * Desktop-only cursor-aware radial spotlight for primary surface cards.
 */
export function Spotlight({
  children,
  className,
  tone = "brand",
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "brand" | "error" | "high" | "warning" | "notice" | "success";
}) {
  const prefersReduced = useReducedMotion();
  const [coords, setCoords] = React.useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const rgbVar = {
    brand: "var(--brand)",
    error: "var(--error)",
    high: "var(--high)",
    warning: "var(--warning)",
    notice: "var(--notice)",
    success: "var(--success)",
  }[tone];

  return (
    <div
      onPointerMove={(e) => {
        if (prefersReduced || e.pointerType !== "mouse") return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        setCoords({
          x: ((e.clientX - rect.left) / rect.width) * 100,
          y: ((e.clientY - rect.top) / rect.height) * 100,
          active: true,
        });
      }}
      onPointerLeave={() => setCoords((prev) => ({ ...prev, active: false }))}
      className={cn("relative overflow-hidden", className)}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden transition-opacity duration-panel md:block"
        style={{
          opacity: coords.active && !prefersReduced ? 1 : 0,
          background: `radial-gradient(280px circle at ${coords.x}% ${coords.y}%, rgb(${rgbVar} / 0.14), transparent 72%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * Route transition wrapper using View Transitions API when supported,
 * with a Motion crossfade + micro vertical shift fallback.
 */
export function PageTransition({
  routeKey,
  children,
  className,
}: {
  routeKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={routeKey}
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
        transition={PAGE_TRANSITION}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Word-by-word masked headline reveal for hero and showcase headings.
 */
export function MaskedWordReveal({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const words = text.split(" ");

  if (prefersReduced) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={cn("inline-flex flex-wrap gap-x-[0.28em]", className)}>
      {words.map((word, index) => (
        <span key={`${word}-${index}`} className="inline-block overflow-hidden align-bottom">
          <motion.span
            initial={{ y: "105%", opacity: 0 }}
            animate={{ y: "0%", opacity: 1 }}
            transition={{
              duration: MOTION_DURATIONS.reveal,
              delay: STAGGER_CONFIG.cappedDelay(index),
              ease: MOTION_EASINGS.reveal,
            }}
            className="inline-block"
          >
            {word}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/**
 * Animated signature accent gradient underline used below major headers.
 */
export function GradientUnderline({ className }: { className?: string }) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      initial={prefersReduced ? { opacity: 1 } : { scaleX: 0, opacity: 0 }}
      animate={{ scaleX: 1, opacity: 1 }}
      transition={{ duration: MOTION_DURATIONS.reveal, ease: MOTION_EASINGS.reveal }}
      className={cn("accent-gradient-bg h-0.5 w-20 origin-left rounded-full", className)}
    />
  );
}

/**
 * Architectural telemetry dot-grid backdrop used selectively in empty states,
 * live crawl headers, and public showcase headers.
 */
export function TelemetryGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden rounded border border-border bg-surface", className)}>
      <div aria-hidden="true" className="telemetry-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * Animated signal dot indicating live telemetry or active crawl streams.
 */
export function SignalPulse({
  tone = "brand",
  active = true,
  className,
}: {
  tone?: "brand" | "success" | "warning" | "error" | "notice";
  active?: boolean;
  className?: string;
}) {
  const toneClass = {
    brand: "bg-brand",
    success: "bg-success",
    warning: "bg-warning",
    error: "bg-error",
    notice: "bg-notice",
  }[tone];

  return (
    <span className={cn("relative inline-flex h-2 w-2 shrink-0 items-center justify-center", className)}>
      {active && (
        <span
          aria-hidden="true"
          className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-70", toneClass)}
        />
      )}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", toneClass)} />
    </span>
  );
}

/**
 * Circular radial reveal helper for smooth light <-> dark theme switching.
 */
export function triggerCircularThemeTransition(
  toggle: () => void,
  origin?: { x: number; y: number } | null,
) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    toggle();
    return;
  }
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };

  if (prefersReduced || typeof doc.startViewTransition !== "function") {
    toggle();
    return;
  }

  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? 28;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  const transition = doc.startViewTransition(() => {
    toggle();
  });

  void transition.ready.then(() => {
    document.documentElement.animate(
      {
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`],
      },
      {
        duration: 420,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        pseudoElement: "::view-transition-new(root)",
      },
    );
  });
}

export { motion, AnimatePresence };
