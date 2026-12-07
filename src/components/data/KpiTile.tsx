"use client";

import * as React from "react";
import { AnimatedNumber, Spotlight } from "@/components/motion";
import { Card } from "@/components/ui/index";
import { cn } from "@/lib/utils";
import { DeltaBadge } from "./DeltaBadge";
import { ProvenanceBadge, type ProvenanceStatus } from "./ProvenanceBadge";
import { Sparkline } from "./charts";

export interface KpiTileProps {
  label: string;
  value: number | string | null | undefined;
  suffix?: string;
  delta?: number | null;
  goodWhen?: "down" | "up";
  deltaSuffix?: string;
  sparkline?: number[];
  caption?: string;
  /** Required for metric surfaces: measured, estimated, imported, or unavailable. */
  provenance?: ProvenanceStatus;
  className?: string;
}

/**
 * Dense KPI tile with tabular numerals, semantic delta, optional sparkline,
 * and honest "Not measured" empty display rather than fake zeros.
 */
export function KpiTile({
  label,
  value,
  suffix = "",
  delta,
  goodWhen = "up",
  deltaSuffix = "",
  sparkline,
  caption,
  provenance,
  className,
}: KpiTileProps) {
  const isUnmeasured = value === null || value === undefined || value === "";
  const provenanceStatus: ProvenanceStatus =
    provenance ?? (isUnmeasured ? "unavailable" : "measured");
  const formatted =
    typeof value === "number" ? `${value.toLocaleString()}${suffix}` : `${value ?? ""}${suffix}`;

  return (
    <Card className={cn("overflow-hidden transition-[border-color,box-shadow] duration-fast ease-telemetry hover:border-border-strong hover:shadow-2", className)}>
      <Spotlight className="flex h-full flex-col justify-between p-4 md:p-5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-overline uppercase text-text-muted">{label}</span>
          <span className="inline-flex items-center gap-2">
            {sparkline && sparkline.length > 1 && <Sparkline data={sparkline} />}
            <ProvenanceBadge status={provenanceStatus} label={label} />
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
          <span className={cn("nums text-display", isUnmeasured ? "text-text-subtle" : "text-text")}>
            {isUnmeasured ? (
              "—"
            ) : typeof value === "number" ? (
              <AnimatedNumber value={value} suffix={suffix} />
            ) : (
              formatted
            )}
          </span>
          {!isUnmeasured && delta !== undefined && delta !== null && (
            <DeltaBadge value={delta} goodWhen={goodWhen} suffix={deltaSuffix} />
          )}
        </div>

        <p className="mt-1.5 text-caption text-text-muted">
          {isUnmeasured ? caption || "Not measured" : caption ?? "\u00A0"}
        </p>
      </Spotlight>
    </Card>
  );
}
