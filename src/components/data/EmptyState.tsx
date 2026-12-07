import * as React from "react";
import { TelemetryGrid } from "@/components/motion";
import { LottieScene, type LottieSceneVariant } from "@/components/motion/LottieScene";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  lottie?: LottieSceneVariant;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Compact empty state with telemetry dot-grid, vector Lottie loop, icon, and primary action.
 */
export function EmptyState({
  icon,
  lottie = "radar-scan",
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <TelemetryGrid className={cn("border-dashed px-6 py-10 text-center", className)}>
      <div className="mx-auto flex max-w-md flex-col items-center gap-3">
        <div className="relative flex items-center justify-center">
          <LottieScene variant={lottie} size={icon ? 64 : 76} />
          {icon && (
            <div className="absolute flex h-9 w-9 items-center justify-center rounded-sm border border-border bg-surface/90 text-text-muted shadow-card">
              {icon}
            </div>
          )}
        </div>
        <div className="space-y-1">
          <h3 className="text-heading text-text">{title}</h3>
          <p className="max-w-[72ch] text-caption text-text-muted">{description}</p>
        </div>
        {action && <div className="pt-1">{action}</div>}
      </div>
    </TelemetryGrid>
  );
}
