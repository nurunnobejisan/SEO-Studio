/**
 * Outcome readiness & impact labels (v3 WP4).
 *
 * A Search Console row is not automatically an impact claim. This module is the
 * single gate between a raw `OutcomeRecord` and any judgment/operator surface:
 * an unavailable measurement, a still-filling after-window or a missing side
 * cannot be reported as an effect. Only `reportable` rows reach judgment, and
 * even then the effect is `estimated` (control-adjusted, correlational), never
 * `measured`.
 */

import type { OutcomeRecord } from "./types.ts";

export type OutcomeReadiness =
  | "unavailable"
  | "after_window_filling"
  | "incomplete"
  | "reportable";

/** Visible provenance labels, kept in one place for every operator surface. */
export const IMPACT_LABELS = {
  measured: "measured",
  estimated: "estimated",
  unavailable: "unavailable",
} as const;

const FILLING_REASON = /still filling|incomplete after window|after.window.*filling/i;

/**
 * Classify an outcome before it is counted. Legacy rows may say
 * `provenance: "measured"` while their reason says the after-window is still
 * filling; those are treated as filling, never as impact.
 */
export function classifyOutcomeReadiness(outcome: OutcomeRecord | null | undefined): OutcomeReadiness {
  if (!outcome) return "unavailable";
  // A filling window is a distinct, withheld state even when WP4's measurement
  // seam has already labelled it `unavailable`. An unrelated unavailable reason
  // (for example, GSC not connected) stays plain `unavailable`.
  if (FILLING_REASON.test(outcome.reason ?? "")) return "after_window_filling";
  if (outcome.provenance !== "measured") return "unavailable";
  if (!outcome.afterComplete) return "after_window_filling";
  if (
    !outcome.changed.before ||
    !outcome.changed.after ||
    !outcome.changed.delta ||
    !outcome.control?.before ||
    !outcome.control.after ||
    !outcome.control.delta
  ) {
    return "incomplete";
  }
  return "reportable";
}

/** The only provenance an effect may claim: unavailable until reportable, then estimated. */
export function impactProvenance(outcome: OutcomeRecord | null | undefined): "estimated" | "unavailable" {
  return classifyOutcomeReadiness(outcome) === "reportable" ? "estimated" : "unavailable";
}

/** Human-readable reason for withholding an effect, or null when reportable. */
export function withholdingReason(outcome: OutcomeRecord | null | undefined): string | null {
  const readiness = classifyOutcomeReadiness(outcome);
  if (readiness === "reportable") return null;
  if (readiness === "after_window_filling") {
    return "After window still filling (Search Console data lag) — no impact reported.";
  }
  if (readiness === "incomplete") {
    return "Missing a changed side, control or delta — no impact reported.";
  }
  return "Outcome unavailable — no impact reported.";
}
