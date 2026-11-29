/**
 * Fix → outcome linkage (v3 WP1).
 *
 * The chain is: model call → review decision → healing approval → CMS deploy →
 * ChangeEvent → OutcomeRecord. A ChangeEvent is the only seam that may create an
 * OutcomeRecord, and an applied fix with no deploy id can never reach it.
 *
 * Attribution groups keep the free-chain and each adapter version separate.
 * Effects are always `estimated`: they are control-adjusted aggregates, not
 * traffic-measured impact for a single page.
 */

import { perChangeEffect } from "../judgment/estimate.ts";
import type { GeoCitabilityDelta } from "./geo-citability.ts";
import { classifyOutcomeReadiness } from "./readiness.ts";
import type { ChangeEvent, FixChain, FixSource, OutcomeRecord } from "./types.ts";

/** Per-decision 3: 20 measured changes per change kind before calling an effect. */
export const MIN_MEASURED_CHANGES = 20;

export class FixChainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FixChainError";
  }
}

/**
 * Fail closed for model-written fixes. Human approval is represented by the
 * approval id; the deploy id proves the CMS path actually ran. Risk tier is
 * deliberately ignored here — auto-pilot never deploys a model change (WP6).
 */
export function assertDeployedFix(chain: FixChain | undefined): void {
  if (!chain) return; // legacy deployment rows predate the chain
  if (chain.source !== "model") return;
  const missing = (["modelCallId", "reviewId", "approvalId", "deployId"] as const).filter(
    (field) => !chain[field],
  );
  if (missing.length > 0) {
    throw new FixChainError(
      `model fix is not traceable: missing ${missing.join(", ")} — no OutcomeRecord may be created`,
    );
  }
}

export interface FixOutcomeGroup {
  /** `kind|provider|adapter` — adapter and free-chain never share a bucket. */
  key: string;
  kind: string;
  source: FixSource;
  provider: string;
  adapterVersion: string | null;
  total: number;
  deployed: number;
  measured: number;
  filling: number;
  excluded: number;
  sampleSize: number;
  status: "measured" | "insufficient_data" | "after_window_filling" | "not_deployed";
  effect: {
    medianNetClicks: number;
    meanNetClicks: number;
    positiveClickShare: number;
    medianNetImpressions: number;
    medianPositionGain: number;
  } | null;
  /** Audit-heuristic evidence only; `estimated`, never an AI-citation measurement. */
  geoCitabilityDelta: {
    sampleSize: number;
    medianScoreDelta: number;
    magnitudeBands: Record<"small" | "medium" | "large", number>;
  } | null;
  provenance: "estimated" | "unavailable";
  note: string;
}

export interface FixOutcomeView {
  generatedAt: string;
  minSample: number;
  rows: FixOutcomeGroup[];
  notes: string[];
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

/**
 * Operator "Fix outcomes" view. Only complete, measured, control-adjusted
 * outcomes count towards the sample. Filling windows are reported, never used.
 */
export function buildFixOutcomeView(
  changes: ChangeEvent[],
  outcomes: OutcomeRecord[],
  now = new Date(),
): FixOutcomeView {
  const byChange = new Map(outcomes.map((outcome) => [outcome.changeId, outcome]));
  const groups = new Map<string, FixOutcomeGroup>();

  function groupFor(change: ChangeEvent): FixOutcomeGroup {
    const chain = change.fixChain;
    const provider = chain?.provider ?? "unattributed";
    const adapterVersion = chain?.adapterVersion ?? null;
    const key = `${change.kind}|${provider}|${adapterVersion ?? "free-chain"}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        kind: change.kind,
        source: chain?.source ?? "deployment",
        provider,
        adapterVersion,
        total: 0,
        deployed: 0,
        measured: 0,
        filling: 0,
        excluded: 0,
        sampleSize: 0,
        status: "not_deployed",
        effect: null,
        geoCitabilityDelta: null,
        provenance: "unavailable",
        note: "",
      };
      groups.set(key, group);
    }
    return group;
  }

  const effects = new Map<string, NonNullable<ReturnType<typeof perChangeEffect>>[]>();
  const geoDeltas = new Map<string, GeoCitabilityDelta[]>();

  for (const change of changes) {
    const group = groupFor(change);
    group.total += 1;
    // A model fix without a deploy id is never counted, even if an outcome row
    // was somehow written for it.
    if (change.fixChain?.source === "model" && !change.fixChain.deployId) {
      group.excluded += 1;
      continue;
    }
    group.deployed += 1;
    const outcome = byChange.get(change.id);
    if (!outcome) {
      group.excluded += 1;
      continue;
    }
    const readiness = classifyOutcomeReadiness(outcome);
    if (readiness === "unavailable") {
      group.excluded += 1;
      continue;
    }
    if (readiness === "after_window_filling") {
      // A filling window is withheld even if a legacy row still says `measured`.
      group.filling += 1;
      continue;
    }
    if (readiness === "incomplete") {
      group.excluded += 1;
      continue;
    }
    group.measured += 1;
    const effect = perChangeEffect(change, outcome);
    if (!effect) {
      // Belt-and-braces: the readiness gate above should already exclude it.
      group.excluded += 1;
      continue;
    }
    const list = effects.get(group.key) ?? [];
    list.push(effect);
    effects.set(group.key, list);
    // Only count an audit delta on a complete measured outcome that already
    // passed the effect gate. An `unavailable` delta never becomes a number.
    if (outcome.geoCitabilityDelta?.provenance === "estimated" && outcome.geoCitabilityDelta.scoreDelta !== null) {
      const deltas = geoDeltas.get(group.key) ?? [];
      deltas.push(outcome.geoCitabilityDelta);
      geoDeltas.set(group.key, deltas);
    }
  }

  const rows = [...groups.values()].sort((a, b) => a.key.localeCompare(b.key)).map((group) => {
    const list = effects.get(group.key) ?? [];
    group.sampleSize = list.length;
    if (group.deployed === 0) {
      group.status = "not_deployed";
      group.note = "No deployed fix — no outcome can be attributed.";
    } else if (group.filling > 0 && group.sampleSize < MIN_MEASURED_CHANGES) {
      group.status = "after_window_filling";
      group.note = `${group.filling} after-window(s) still filling; not counted.`;
    } else if (group.sampleSize < MIN_MEASURED_CHANGES) {
      group.status = "insufficient_data";
      group.note = `${group.sampleSize}/${MIN_MEASURED_CHANGES} complete measured changes.`;
    } else {
      group.status = "measured";
      group.provenance = "estimated";
      group.note = "Control-adjusted aggregate; correlational, not causal.";
      const netClicks = list.map((effect) => effect.netClicks);
      const positive = list.filter((effect) => effect.netClicks > 0).length;
      group.effect = {
        medianNetClicks: median(netClicks) ?? 0,
        meanNetClicks: round(netClicks.reduce((sum, value) => sum + value, 0) / netClicks.length),
        positiveClickShare: round(positive / netClicks.length, 3),
        medianNetImpressions: median(list.map((effect) => effect.netImpressions)) ?? 0,
        medianPositionGain: median(list.map((effect) => effect.positionGain)) ?? 0,
      };
      const deltas = geoDeltas.get(group.key) ?? [];
      if (deltas.length > 0) {
        const values = deltas.map((delta) => delta.scoreDelta!).sort((a, b) => a - b);
        const mid = Math.floor(values.length / 2);
        const bands = { small: 0, medium: 0, large: 0 };
        for (const delta of deltas) bands[delta.magnitudeBand!] += 1;
        group.geoCitabilityDelta = {
          sampleSize: deltas.length,
          medianScoreDelta: values.length % 2 === 0 ? (values[mid - 1]! + values[mid]!) / 2 : values[mid]!,
          magnitudeBands: bands,
        };
      }
    }
    return group;
  });

  return {
    generatedAt: now.toISOString(),
    minSample: MIN_MEASURED_CHANGES,
    rows,
    notes: [
      "Effects are control-adjusted estimates, never traffic-measured impact.",
      "A still-filling or unavailable after-window is withheld, not reported as impact.",
      "A fix without a deploy id cannot produce an OutcomeRecord.",
      "Adapter and free-chain fixes are separate rows; samples below 20 are never called effects.",
      "GEO citability delta is an audit-heuristic estimate, not a measurement of AI citations.",
    ],
  };
}
