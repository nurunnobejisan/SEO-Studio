import * as React from "react";
import { Skeleton } from "@/components/ui/index";
import { cn } from "@/lib/utils";

export interface LoadingStateProps {
  label?: string;
  className?: string;
}

/** Shared async loading pattern: announced once, with a stable skeleton shape. */
export function LoadingState({ label = "Loading data", className }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-atomic="true"
      className={cn("surface-card space-y-2 p-4", className)}
    >
      <span className="sr-only">{label}</span>
      <Skeleton className="h-4 w-1/3" aria-hidden="true" />
      <Skeleton className="h-10 w-full" aria-hidden="true" />
      <Skeleton className="h-4 w-2/3" aria-hidden="true" />
    </div>
  );
}
