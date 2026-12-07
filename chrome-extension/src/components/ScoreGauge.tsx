import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { EXT_REVEAL_EASE, EXT_SPRING, ExtCountUp, ExtSpotlight } from "./MotionPrimitives";

interface Props {
  score: number;
  label: string;
  sublabel?: string;
  color?: string;
  size?: number;
}

export function ScoreGauge({
  score,
  label,
  sublabel = "/ 100",
}: Props) {
  const prefersReduced = useReducedMotion();
  const safeScore = Math.min(100, Math.max(0, Math.round(score)));

  let statusText = "OPTIMAL";
  let statusBadgeStyle = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
  let dotColor = "bg-emerald-400";
  let barColor = "bg-emerald-500";
  let strokeHex = "#10b981";
  let spotlightRgb = "16, 185, 129";

  if (safeScore < 70) {
    statusText = "CRITICAL";
    statusBadgeStyle = "bg-rose-500/10 text-rose-400 border-rose-500/20";
    dotColor = "bg-rose-400";
    barColor = "bg-rose-500";
    strokeHex = "#f43f5e";
    spotlightRgb = "244, 63, 94";
  } else if (safeScore < 90) {
    statusText = "NEEDS REVIEW";
    statusBadgeStyle = "bg-amber-500/10 text-amber-400 border-amber-500/20";
    dotColor = "bg-amber-400";
    barColor = "bg-amber-500";
    strokeHex = "#f59e0b";
    spotlightRgb = "245, 158, 11";
  }

  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (safeScore / 100) * circumference;

  return (
    <motion.div
      whileHover={prefersReduced ? undefined : { y: -2 }}
      transition={EXT_SPRING}
      className="ext-glass rounded-xl transition hover:border-white/20"
    >
      <ExtSpotlight color={spotlightRgb} className="rounded-xl p-3 text-[#FAFAFA]">
        {/* Top row: Label + Status Pill */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[11px] font-medium text-[#A1A1AA]">
            {label}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${statusBadgeStyle}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotColor} ${prefersReduced ? "" : "animate-pulse"}`} />
            <span>{statusText}</span>
          </span>
        </div>

        {/* Middle row: Numerical Score + Mini Radial Progress */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span className="font-mono text-2xl font-semibold tracking-tight text-[#FAFAFA]">
              <ExtCountUp value={safeScore} />
            </span>
            <span className="nums text-xs font-normal text-[#71717A]">
              {sublabel}
            </span>
          </div>

          <svg className="h-9 w-9 -rotate-90 shrink-0" viewBox="0 0 38 38" aria-hidden="true">
            <circle
              cx="19"
              cy="19"
              r={radius}
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="3.2"
              fill="none"
            />
            <motion.circle
              cx="19"
              cy="19"
              r={radius}
              stroke={strokeHex}
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              initial={prefersReduced ? false : { strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 0.85, ease: EXT_REVEAL_EASE }}
            />
          </svg>
        </div>

        {/* Bottom row: Precision Micro-Progress Bar */}
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <motion.div
            className={`h-full origin-left rounded-full ${barColor}`}
            initial={prefersReduced ? false : { scaleX: 0 }}
            animate={{ scaleX: safeScore / 100 }}
            transition={EXT_SPRING}
          />
        </div>
      </ExtSpotlight>
    </motion.div>
  );
}
