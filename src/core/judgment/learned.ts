/**
 * TypeScript port of `ml/judgment/predict.py` (v3 WP2).
 *
 * Only `predict` is ported. The model is off by default (`ML_LEARNED_RANKER`
 * must be `on`) and is used solely to ORDER suggestions labelled `estimated`.
 * It never hides a rules finding and never changes a rules score.
 */

export const ML_LEARNED_RANKER_ENV = "ML_LEARNED_RANKER";

const FORBIDDEN_KEYS = new Set([
  "text", "body", "content", "url", "pageUrl", "page_url", "siteUrl", "site_url",
  "query", "queries", "propertyId", "property_id", "tenantId", "tenant_id",
  "input", "prompt", "output", "candidateOutput", "candidate_output",
  "originalOutput", "reviewer",
]);

export interface LearnedRow {
  changeKind: string;
  pageType: string;
  pack: string;
  magnitudeBand: "small" | "medium" | "large";
  [key: string]: unknown;
}

export interface LearnedModel {
  modelVersion: string;
  signWeights: Record<string, Record<string, number>>;
  bandWeights: Record<string, Record<string, number>>;
  provenance: "estimated";
}

export interface LearnedEffect {
  sign: string;
  band: string;
  estimatedNetClicks: number;
  confidence: "low" | "medium";
  provenance: "estimated";
}

export function isLearnedRankerEnabled(): boolean {
  return process.env[ML_LEARNED_RANKER_ENV]?.trim().toLowerCase() === "on";
}

/** Fail closed on anything that could carry client text, URLs or ids. */
export function assertDeidentified(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) assertDeidentified(item);
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`learned ranker refuses PII-bearing key: ${key}`);
      }
      assertDeidentified(nested);
    }
  }
}

function featuresOf(row: LearnedRow): Record<string, number> {
  assertDeidentified(row);
  if (!["small", "medium", "large"].includes(row.magnitudeBand)) {
    throw new Error(`invalid magnitudeBand: ${row.magnitudeBand}`);
  }
  const category = (value: unknown): string => String(value ?? "unknown").trim().toLowerCase().replace(/\s+/g, "_") || "unknown";
  return {
    [`changeKind:${category(row.changeKind)}`]: 1,
    [`pageType:${category(row.pageType)}`]: 1,
    [`pack:${category(row.pack)}`]: 1,
    [`magnitudeBand:${category(row.magnitudeBand)}`]: 1,
  };
}

function argmax(weights: Record<string, Record<string, number>>, features: Record<string, number>) {
  const labels = Object.keys(weights).sort();
  if (labels.length === 0) throw new Error("learned ranker model has no labels");
  const scores = labels.map((label) => {
    const vector = weights[label] ?? {};
    return {
      label,
      score: Object.entries(features).reduce((sum, [key, value]) => sum + (vector[key] ?? 0) * value, 0),
    };
  });
  const best = [...scores].sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))[0]!;
  const runnerUp = [...scores].sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))[1];
  return { label: best.label, score: best.score, margin: best.score - (runnerUp?.score ?? 0) };
}

const BAND_MIDPOINT: Record<string, number> = { small: 2, medium: 10, large: 30 };

/** Pure parity twin of Python `ml.judgment.predict.predict`. */
export function predictLearnedEffect(model: LearnedModel, row: LearnedRow): LearnedEffect {
  const features = featuresOf(row);
  const sign = argmax(model.signWeights, features);
  const band = argmax(model.bandWeights, features);
  return {
    sign: sign.label,
    band: band.label,
    estimatedNetClicks: BAND_MIDPOINT[band.label] ?? 0,
    confidence: Math.min(sign.margin, band.margin) < 0.5 ? "low" : "medium",
    provenance: "estimated",
  };
}

/**
 * Order-only helper. Items are returned with a new `estimated` field; nothing
 * is removed, re-scored or hidden. Use only when the flag is on and eval won.
 */
export function orderByLearnedEffect<T extends LearnedRow>(
  items: T[],
  model: LearnedModel | null,
): Array<T & { estimatedEffect: LearnedEffect | null }> {
  if (!isLearnedRankerEnabled() || !model) {
    return items.map((item) => ({ ...item, estimatedEffect: null }));
  }
  return items
    .map((item) => ({ ...item, estimatedEffect: predictLearnedEffect(model, item) }))
    .sort(
      (a, b) =>
        (b.estimatedEffect?.estimatedNetClicks ?? 0) - (a.estimatedEffect?.estimatedNetClicks ?? 0),
    );
}
