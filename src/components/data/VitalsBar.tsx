"use client";

import * as React from "react";
import { Monitor, Smartphone } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/index";
import type { CoreWebVitalsReport } from "@/core/full-audit/types";
import { cn } from "@/lib/utils";
import { ProvenanceBadge, type ProvenanceStatus } from "./ProvenanceBadge";

export interface VitalMetric {
  label: "LCP" | "INP" | "CLS" | string;
  goodPct: number;
  needsWorkPct: number;
  poorPct: number;
  measuredValue?: string;
}

export interface VitalsBarProps {
  coreWebVitals?: CoreWebVitalsReport;
  desktop?: VitalMetric[];
  mobile?: VitalMetric[];
  provenance?: ProvenanceStatus;
  className?: string;
}

/**
 * 100% stacked horizontal Core Web Vitals bar with Desktop/Mobile toggle,
 * smooth segment width transitions, percentage tooltips, and provenance badge.
 */
export function VitalsBar({ coreWebVitals, desktop, mobile, provenance, className }: VitalsBarProps) {
  const [activeDevice, setActiveDevice] = React.useState<"desktop" | "mobile">("desktop");
  const deviceSnapshot = coreWebVitals?.[activeDevice];
  const metrics = deviceSnapshot?.metrics ?? (activeDevice === "desktop" ? desktop : mobile);
  const hasData = Boolean(metrics && metrics.length > 0);
  const resolvedProvenance: ProvenanceStatus = !hasData
    ? "unavailable"
    : deviceSnapshot?.provenance ?? provenance ?? coreWebVitals?.provenance ?? "measured";

  return (
    <Card className={cn("flex flex-col justify-between", className)}>
      <CardHeader>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Core Web Vitals</CardTitle>
            <ProvenanceBadge
              status={resolvedProvenance}
              label="Core Web Vitals"
            />
          </div>
          <CardDescription>LCP, INP, and CLS share distribution</CardDescription>
        </div>
        <div
          role="group"
          aria-label="Core Web Vitals device view"
          className="inline-flex rounded-sm border border-border bg-surface-2 p-0.5"
        >
          <button
            type="button"
            aria-pressed={activeDevice === "desktop"}
            onClick={() => setActiveDevice("desktop")}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-sm px-2.5 text-caption font-medium transition-all duration-200",
              activeDevice === "desktop"
                ? "bg-surface text-text shadow-specular ring-1 ring-border/70"
                : "text-text-muted hover:text-text"
            )}
          >
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            Desktop
          </button>
          <button
            type="button"
            aria-pressed={activeDevice === "mobile"}
            onClick={() => setActiveDevice("mobile")}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-sm px-2.5 text-caption font-medium transition-all duration-200",
              activeDevice === "mobile"
                ? "bg-surface text-text shadow-specular ring-1 ring-border/70"
                : "text-text-muted hover:text-text"
            )}
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            Mobile
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {!hasData ? (
          <div className="space-y-3 py-4">
            {["LCP", "INP", "CLS"].map((label) => (
              <div key={label} className="space-y-1">
                <div className="flex items-center justify-between text-caption">
                  <span className="font-medium text-text">{label}</span>
                  <span className="text-text-subtle">Not measured</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-surface-2" />
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3.5">
            {metrics!.map((m) => {
              const total = Math.max(1, m.goodPct + m.needsWorkPct + m.poorPct);
              const g = (m.goodPct / total) * 100;
              const n = (m.needsWorkPct / total) * 100;
              const p = (m.poorPct / total) * 100;
              const goodRounded = Math.round(g);
              const needsRounded = Math.round(n);
              const poorRounded = Math.round(p);
              const tooltip = `Good: ${goodRounded}% · Needs improvement: ${needsRounded}% · Poor: ${poorRounded}%`;

              return (
                <div key={m.label} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-caption">
                    <span className="font-medium text-text">{m.label}</span>
                    <span className="nums text-text-muted text-right">
                      {m.measuredValue ? m.measuredValue : `${goodRounded}% good`}
                    </span>
                  </div>
                  <div
                    role="img"
                    aria-label={`${m.label}: ${goodRounded}% good, ${needsRounded}% needs improvement, ${poorRounded}% poor`}
                    title={tooltip}
                    className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      title={tooltip}
                      style={{ width: `${g}%` }}
                      className="h-full bg-success transition-all duration-300 ease-out"
                    />
                    <div
                      title={tooltip}
                      style={{ width: `${n}%` }}
                      className="h-full bg-warning transition-all duration-300 ease-out"
                    />
                    <div
                      title={tooltip}
                      style={{ width: `${p}%` }}
                      className="h-full bg-error transition-all duration-300 ease-out"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 border-t border-border pt-3 text-caption text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" /> Good
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" /> Needs improvement
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-error" aria-hidden="true" /> Poor
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
