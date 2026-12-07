"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/index";
import { MOTION_DURATIONS, MOTION_EASINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";

export interface DistributionPoint {
  category: string;
  errors: number;
  warnings: number;
  notices: number;
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number | string;
  color?: string;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded border border-border bg-surface p-2.5 text-caption text-text shadow-pop">
      {label && <p className="mb-1.5 font-medium text-text">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-text-muted">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="nums font-medium text-text">
              {typeof entry.value === "number" ? entry.value.toLocaleString() : entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Stacked issue distribution bar chart per audit dimension using status CSS variables.
 */
export function DistributionChart({
  data,
  title = "Issue Distribution by Category",
  description = "Errors, warnings, and notices across site audit dimensions",
  className,
}: {
  data: DistributionPoint[];
  title?: string;
  description?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <Card className={className}>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-56 items-center justify-center text-caption text-text-muted">
            Run a full audit to populate category issue counts.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgb(var(--border))" vertical={false} />
                <XAxis
                  dataKey="category"
                  tick={{ fill: "rgb(var(--text-muted))", fontSize: 11 }}
                  axisLine={{ stroke: "rgb(var(--border))" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "rgb(var(--text-muted))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Bar
                  dataKey="errors"
                  name="Errors"
                  stackId="a"
                  fill="rgb(var(--error))"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={!prefersReduced}
                  animationDuration={750}
                  animationEasing="ease-out"
                />
                <Bar
                  dataKey="warnings"
                  name="Warnings"
                  stackId="a"
                  fill="rgb(var(--warning))"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={!prefersReduced}
                  animationDuration={750}
                  animationBegin={100}
                  animationEasing="ease-out"
                />
                <Bar
                  dataKey="notices"
                  name="Notices"
                  stackId="a"
                  fill="rgb(var(--notice))"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={!prefersReduced}
                  animationDuration={750}
                  animationBegin={200}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export interface TrendPoint {
  date: string;
  score: number;
  issues?: number;
}

/**
 * Line chart tracking overall health score and issue totals across crawls.
 */
export function TrendChart({
  data,
  title = "Health & Issue Trend",
  description = "Score progression across recorded crawls",
  className,
}: {
  data: TrendPoint[];
  title?: string;
  description?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <Card className={className}>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-56 items-center justify-center text-caption text-text-muted">
            No historical crawls recorded yet.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgb(var(--border))" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "rgb(var(--text-muted))", fontSize: 11 }}
                  axisLine={{ stroke: "rgb(var(--border))" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "rgb(var(--text-muted))", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Line
                  type="monotone"
                  dataKey="score"
                  name="Health score"
                  stroke="rgb(var(--brand))"
                  strokeWidth={2.2}
                  dot={{ r: 3, fill: "rgb(var(--brand))" }}
                  isAnimationActive={!prefersReduced}
                  animationDuration={900}
                  animationEasing="ease-out"
                />
                {data.some((d) => typeof d.issues === "number") && (
                  <Line
                    type="monotone"
                    dataKey="issues"
                    name="Issues"
                    stroke="rgb(var(--error))"
                    strokeWidth={1.8}
                    dot={{ r: 2.5, fill: "rgb(var(--error))" }}
                    isAnimationActive={!prefersReduced}
                    animationDuration={900}
                    animationBegin={150}
                    animationEasing="ease-out"
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export interface DonutSlice {
  name: string;
  value: number;
  tone?: "error" | "warning" | "notice" | "success" | "brand";
}

const DONUT_TONE_COLOR: Record<NonNullable<DonutSlice["tone"]>, string> = {
  error: "rgb(var(--error))",
  warning: "rgb(var(--warning))",
  notice: "rgb(var(--notice))",
  success: "rgb(var(--success))",
  brand: "rgb(var(--brand))",
};

/**
 * Donut chart with sweeping entrance animation and semantic severity fills.
 */
export function CategoryDonutChart({
  data,
  title = "Severity Composition",
  description = "Share of open findings across audit tiers",
  centerValue,
  centerLabel,
  className,
}: {
  data: DonutSlice[];
  title?: string;
  description?: string;
  centerValue?: string | number;
  centerLabel?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const nonEmpty = data.filter((d) => d.value > 0);

  return (
    <Card className={className}>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {nonEmpty.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-caption text-text-muted">
            Run a full audit to inspect severity composition.
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <div className="relative h-44 w-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip content={<ChartTooltip />} />
                  <Pie
                    data={nonEmpty}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={72}
                    paddingAngle={3}
                    strokeWidth={0}
                    isAnimationActive={!prefersReduced}
                    animationDuration={850}
                    animationEasing="ease-out"
                  >
                    {nonEmpty.map((slice) => (
                      <Cell
                        key={slice.name}
                        fill={DONUT_TONE_COLOR[slice.tone ?? "brand"]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              {(centerValue !== undefined || centerLabel) && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  {centerValue !== undefined && (
                    <span className="nums font-display text-title font-semibold text-text">
                      {centerValue}
                    </span>
                  )}
                  {centerLabel && (
                    <span className="text-[11px] font-medium text-text-muted">
                      {centerLabel}
                    </span>
                  )}
                </div>
              )}
            </div>
            <ul className="flex-1 space-y-2 text-caption">
              {data.map((slice) => (
                <li key={slice.name} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-text">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: DONUT_TONE_COLOR[slice.tone ?? "brand"] }}
                      aria-hidden="true"
                    />
                    {slice.name}
                  </span>
                  <span className="nums font-semibold text-text">{slice.value}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * 80x24 inline sparkline without axes for dense KPI tiles.
 */
export function Sparkline({
  data,
  tone = "brand",
  className,
}: {
  data: number[];
  tone?: "brand" | "success" | "error" | "muted";
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  if (data.length < 2) return null;
  const width = 80;
  const height = 24;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - 3 - ((val - min) / span) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const strokeClass = {
    brand: "stroke-brand",
    success: "stroke-success",
    error: "stroke-error",
    muted: "stroke-text-muted",
  }[tone];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("shrink-0 overflow-visible", className)}
      aria-hidden="true"
    >
      <motion.polyline
        fill="none"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
        className={strokeClass}
        initial={prefersReduced ? false : { pathLength: 0, opacity: 0.3 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{
          duration: MOTION_DURATIONS.hero,
          ease: MOTION_EASINGS.reveal,
        }}
      />
    </svg>
  );
}
