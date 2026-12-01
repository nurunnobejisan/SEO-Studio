/**
 * Single GEO visibility score.
 *
 * The score is deliberately additive: on-page readiness comes from the existing
 * `estimated` citability heuristic, provider mention rate comes from measured
 * answers (`false` = measured absence, `null` = not measured), and Google AI
 * Overviews stays `unavailable`. With no measured provider answer the score is
 * `null`, never 0 — 0 would wrongly claim a measured absence.
 */

import type { CitabilityScore } from "../../../rules/geo/types";
import { createAiOverviewsAdapter } from "./adapters";
import type { ProviderSummary, VisibilitySummary } from "./types";

export type ScoreProvenance = "measured" | "estimated" | "unavailable";

export interface GeoVisibilityScore {
  /** 0–100, or null when no provider answer was measured. */
  score: number | null;
  provenance: ScoreProvenance;
  reason: string;
  formula: string;
  components: {
    onPageCitability: {
      score: number | null;
      provenance: "estimated" | "unavailable";
      reason: string;
    };
    providerMentions: {
      /** 0–100 converted from the measured mention rate, or null. */
      score: number | null;
      mentionRate: number | null;
      measuredAnswers: number;
      provenance: "measured" | "unavailable";
      reason: string;
    };
    aiOverviews: {
      value: null;
      provenance: "unavailable";
      reason: string;
    };
  };
}

export interface LabelledProviderMetric extends ProviderSummary {
  provenance: "measured" | "unavailable";
}

export const GEO_SCORE_FORMULA =
  "round(0.40 × estimated on-page citability + 0.60 × measured provider mention rate); provider-only when no page snapshot is supplied; null when no answer was measured";

function clampPercent(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

/**
 * Derive the score without mutating the input summary. This function is pure so
 * it can be tested with fixtures and reused by both the POST and GET endpoints.
 */
export function buildGeoVisibilityScore(opts: {
  citability: CitabilityScore | null;
  summary: VisibilitySummary;
}): GeoVisibilityScore {
  const measuredAnswers = opts.summary.availableAnswers;
  const hasMeasuredAnswers = measuredAnswers > 0 && opts.summary.mentionRate !== null;
  const mentionRate = hasMeasuredAnswers ? opts.summary.mentionRate : null;
  const providerScore = hasMeasuredAnswers ? clampPercent((mentionRate ?? 0) * 100) : null;

  const onPageCitability = opts.citability
    ? {
        score: clampPercent(opts.citability.score),
        provenance: "estimated" as const,
        reason: `${opts.citability.label} is an on-page heuristic over measured page facts; it does not measure AI citations.`,
      }
    : {
        score: null,
        provenance: "unavailable" as const,
        reason: "No page snapshot was supplied, so on-page citability could not be estimated.",
      };

  const providerMentions = hasMeasuredAnswers
    ? {
        score: providerScore,
        mentionRate,
        measuredAnswers,
        provenance: "measured" as const,
        reason: `${measuredAnswers} provider answer(s) were measured; mention rate ${((mentionRate ?? 0) * 100).toFixed(1)}%.`,
      }
    : {
        score: null,
        mentionRate: null,
        measuredAnswers,
        provenance: "unavailable" as const,
        reason: "No configured provider returned a measured answer; absence is not inferred.",
      };

  const aiOverviews = {
    value: null,
    provenance: "unavailable" as const,
    reason: createAiOverviewsAdapter().unavailableReason(),
  };

  const components = { onPageCitability, providerMentions, aiOverviews };

  if (!hasMeasuredAnswers || providerScore === null) {
    return {
      score: null,
      provenance: "unavailable",
      reason: "No AI provider answer was measured, so the score is unavailable (not zero).",
      formula: GEO_SCORE_FORMULA,
      components,
    };
  }

  if (onPageCitability.score !== null) {
    return {
      score: clampPercent(0.4 * onPageCitability.score + 0.6 * providerScore),
      provenance: "estimated",
      reason: "40% estimated on-page citability plus 60% measured provider mention rate; the blended score is estimated, not a measured citation count.",
      formula: GEO_SCORE_FORMULA,
      components,
    };
  }

  return {
    score: providerScore,
    provenance: "measured",
    reason: "Based only on measured provider answers; no page snapshot was supplied for on-page citability.",
    formula: GEO_SCORE_FORMULA,
    components,
  };
}

/** Label existing provider summaries without touching their measured values. */
export function labelProviderMetrics(byProvider: ProviderSummary[]): LabelledProviderMetric[] {
  return byProvider.map((metric) => ({
    ...metric,
    provenance: metric.available ? "measured" : "unavailable",
  }));
}
