import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 1.2s shimmer loading placeholder using surface tokens.
 */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton-shimmer rounded-sm bg-surface-2", className)}
      {...props}
    />
  );
}

export function Spinner({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const cls = size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-7 w-7" : "h-5 w-5";
  return <Loader2 className={cn("animate-spin text-text-muted", cls)} aria-label="Loading" />;
}


export function MetricCardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-border bg-surface p-4">
      <div className="h-3 w-24 rounded bg-canvas" />
      <div className="mt-2 h-6 w-16 rounded bg-canvas" />
    </div>
  );
}

export function DataTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="animate-pulse space-y-2 rounded-xl border border-border bg-surface p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-8 w-full rounded bg-canvas" />
      ))}
    </div>
  );
}

export function ChartPanelSkeleton() {
  return <div className="h-48 w-full animate-pulse rounded-xl border border-border bg-surface p-4" />;
}
