"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_FEATURE_STATUS_BY_ID,
  FEATURE_STATUS_PRESENTATION,
  type EvaluatedFeatureStatus,
  type FeatureStatus,
} from "@/config/feature-status-types";

export interface FeatureStatusBadgeProps {
  featureId: string;
  /** Optional explicit status (e.g. derived from live client state like aiStatus.state === "ready"). */
  overrideStatus?: FeatureStatus;
  /** Optional fallback status when registry lookup has not hydrated yet. */
  fallbackStatus?: FeatureStatus;
  /** Pass preloaded map from context/server to avoid an extra fetch. */
  statusMap?: Record<string, EvaluatedFeatureStatus>;
  className?: string;
}

/**
 * Renders the single-source-of-truth capability badge (`Live`, `Beta`,
 * `Coming soon`, or `Labs`). Never renders `"Live"` from static optimism if a
 * module's fallback is gated behind a health check.
 */
export function FeatureStatusBadge({
  featureId,
  overrideStatus,
  fallbackStatus,
  statusMap,
  className,
}: FeatureStatusBadgeProps) {
  const entry = statusMap?.[featureId] ?? DEFAULT_FEATURE_STATUS_BY_ID[featureId];
  const resolvedStatus: FeatureStatus =
    overrideStatus ?? entry?.effectiveStatus ?? fallbackStatus ?? "beta";
  const presentation = FEATURE_STATUS_PRESENTATION[resolvedStatus];

  return (
    <Badge
      variant={presentation.variant}
      dot={resolvedStatus === "live"}
      title={entry?.description}
      className={className}
    >
      {presentation.label}
    </Badge>
  );
}
