/**
 * GEO citability delta (v3 WP3).
 *
 * This is an arithmetic difference between two already-computed, documented
 * on-page citability heuristic scores. It is `estimated`, never `measured`:
 * the inputs are measured from the page, but no AI engine was queried and no
 * real citation was observed. A delta is refused when the audit version or
 * component set changes, or when the timestamps do not move forward.
 */

import type { GeoAuditReport } from "../../../rules/geo/types.ts";

export type GeoDeltaBand = "small" | "medium" | "large";

export interface GeoCitabilityComponentDelta {
  id: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  provenance: "estimated";
}

export interface GeoCitabilityDelta {
  id: "geo_citability_delta";
  metric: "geo_citability_delta";
  provenance: "estimated" | "unavailable";
  before: { score: number; capturedAt: string; version: string } | null;
  after: { score: number; capturedAt: string; version: string } | null;
  scoreDelta: number | null;
  componentDeltas: GeoCitabilityComponentDelta[];
  magnitudeBand: GeoDeltaBand | null;
  formula: string | null;
  reason?: string;
  note: string;
}

const NOTE =
  "Arithmetic delta of the documented on-page citability heuristic; not a measurement of citations in ChatGPT, Perplexity, Claude or Google AI Overviews.";

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Same thresholds as `ml/judgment/features.band_of`, applied to the delta. */
export function geoDeltaBand(delta: number): GeoDeltaBand {
  const magnitude = Math.abs(delta);
  if (magnitude < 5) return "small";
  if (magnitude < 20) return "medium";
  return "large";
}

function unavailable(reason: string): GeoCitabilityDelta {
  return {
    id: "geo_citability_delta",
    metric: "geo_citability_delta",
    provenance: "unavailable",
    before: null,
    after: null,
    scoreDelta: null,
    componentDeltas: [],
    magnitudeBand: null,
    formula: null,
    reason,
    note: NOTE,
  };
}

/**
 * Compute the before→after citability delta. Both reports must exist, be
 * chronologically ordered and use the same audit + heuristic versions.
 */
export function computeGeoCitabilityDelta(
  before: GeoAuditReport | null | undefined,
  after: GeoAuditReport | null | undefined,
): GeoCitabilityDelta {
  if (!before) return unavailable("No before GEO audit — delta is unavailable.");
  if (!after) return unavailable("No after GEO audit — delta is unavailable.");
  if (before.capturedAt >= after.capturedAt) {
    return unavailable("After audit is not newer than the before audit; no delta computed.");
  }
  if (before.version !== after.version || before.citability.version !== after.citability.version) {
    return unavailable("Audit or citability heuristic version changed; deltas are not comparable.");
  }
  if (before.citability.provenance !== "estimated" || after.citability.provenance !== "estimated") {
    return unavailable("Citability is not an estimated heuristic in both audits; no delta computed.");
  }

  const beforeComponents = new Map(before.citability.components.map((component) => [component.id, component]));
  const afterComponents = new Map(after.citability.components.map((component) => [component.id, component]));
  if (
    beforeComponents.size !== afterComponents.size ||
    [...beforeComponents.keys()].some((id) => !afterComponents.has(id))
  ) {
    return unavailable("Citability component sets differ; no component delta computed.");
  }

  const componentDeltas: GeoCitabilityComponentDelta[] = [...beforeComponents.values()].map((component) => {
    const later = afterComponents.get(component.id)!;
    return {
      id: component.id,
      label: component.label,
      before: component.score,
      after: later.score,
      delta: round(later.score - component.score),
      provenance: "estimated",
    };
  });
  const scoreDelta = round(after.citability.score - before.citability.score);

  return {
    id: "geo_citability_delta",
    metric: "geo_citability_delta",
    provenance: "estimated",
    before: {
      score: before.citability.score,
      capturedAt: before.capturedAt,
      version: before.citability.version,
    },
    after: {
      score: after.citability.score,
      capturedAt: after.capturedAt,
      version: after.citability.version,
    },
    scoreDelta,
    componentDeltas,
    magnitudeBand: geoDeltaBand(scoreDelta),
    formula: before.citability.formula,
    note: NOTE,
  };
}
