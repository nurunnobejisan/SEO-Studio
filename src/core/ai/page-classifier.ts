/**
 * In-process page-type classifier port (v2 WP5 follow-up, D-044).
 *
 * This is a port of `predict` only — training stays in Python. Feature
 * extraction is deliberately byte-identical to `ml/retrieve/classifier.py`;
 * `tests/page-classifier-parity.test.ts` checks both implementations against
 * the same fixtures. Nothing imports this module automatically: a human must
 * first train on real labelled rows, score >= 0.85 macro-F1 on golden v2 and
 * promote through `ml.serve.register`. Until then the rules engine owns
 * page-type routing.
 */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";

export const CLASSIFIER_MODEL_VERSION = 1;
export const CLASSIFIER_FEATURE_HASH = "sha256-8";
export const CLASSIFIER_GATE_MACRO_F1 = 0.85;

const TEXT_BUCKETS = 512n;
const MAX_TEXT_TOKENS = 400;
const TOKEN_SPLIT = /[a-z0-9]+/g;

export interface ClassifierModel {
  version: number;
  featureHash: string;
  labels: string[];
  weights: Record<string, Record<string, number>>;
  bias: Record<string, number>;
  trainedRows?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bucketWords(wordCount: number): string {
  if (wordCount <= 0) return "0";
  return String(Math.min(Math.floor(Math.log2(wordCount)) + 1, 16));
}

/** SHA-256 truncated to 64 bits; sign is the top bit (Python parity, D-044). */
function hashedToken(token: string): { key: string; sign: number } {
  const digest = createHash("sha256").update(token, "utf8").digest().subarray(0, 8);
  const value = BigInt(`0x${digest.toString("hex")}`);
  const sign = (value >> 63n) & 1n ? -1 : 1;
  return { key: `tok:${value % TEXT_BUCKETS}`, sign };
}

/** Deterministic sparse features from *measured* input fields only. */
export function extractClassifierFeatures(input: unknown): Record<string, number> {
  const source = isRecord(input) ? input : {};
  const measured = isRecord(source.measured) ? source.measured : {};
  const features: Record<string, number> = {};

  if (Array.isArray(measured.jsonLdTypes)) {
    for (const value of measured.jsonLdTypes) {
      if (typeof value === "string" && value) features[`ld:${value}`] = 1;
    }
  }

  const h1 = measured.h1Count;
  if (typeof h1 === "number" && Number.isFinite(h1)) {
    features[h1 > 1 ? "h1:many" : h1 === 1 ? "h1:one" : "h1:none"] = 1;
  }
  const widget = measured.hasBookingWidget;
  if (typeof widget === "boolean") features[`widget:${widget ? 1 : 0}`] = 1;
  const words = measured.wordCount;
  if (typeof words === "number" && Number.isFinite(words)) {
    features[`words:${bucketWords(Math.trunc(words))}`] = 1;
  }

  if (typeof source.url === "string") {
    const path = source.url.split("?", 1)[0]!.toLowerCase();
    const tokens = path.match(TOKEN_SPLIT) ?? [];
    for (const token of tokens.filter((t) => t.length >= 3).slice(0, 8)) {
      features[`path:${token}`] = 1;
    }
  }

  if (typeof source.text === "string") {
    const counts: Record<string, number> = {};
    const tokens = source.text.toLowerCase().match(TOKEN_SPLIT) ?? [];
    for (const token of tokens.slice(0, MAX_TEXT_TOKENS)) {
      if (token.length < 3) continue;
      const { key, sign } = hashedToken(token);
      counts[key] = (counts[key] ?? 0) + sign;
    }
    for (const [key, value] of Object.entries(counts)) {
      if (value) features[key] = Number(value.toFixed(6));
    }
  }

  return features;
}

function sigmoid(score: number): number {
  return score >= 0
    ? 1 / (1 + Math.exp(-score))
    : Math.exp(score) / (1 + Math.exp(score));
}

/** Fail closed on any model that was not trained with this feature extractor. */
export function assertClassifierModel(model: ClassifierModel): void {
  if (model.version !== CLASSIFIER_MODEL_VERSION) {
    throw new Error(`unsupported classifier model version: ${model.version}`);
  }
  if (model.featureHash !== CLASSIFIER_FEATURE_HASH) {
    throw new Error(`unsupported classifier feature hash: ${model.featureHash}`);
  }
  if (!Array.isArray(model.labels) || model.labels.length < 2) {
    throw new Error("classifier model needs at least two labels");
  }
}

export interface ClassifierPrediction {
  label: string;
  probabilities: Record<string, number>;
}

/** Port of Python `predict`: highest sigmoid score, ties alphabetical. */
export function predictPageType(model: ClassifierModel, input: unknown): ClassifierPrediction {
  assertClassifierModel(model);
  const features = extractClassifierFeatures(input);
  const probabilities: Record<string, number> = {};
  for (const label of model.labels) {
    const weights = model.weights[label] ?? {};
    let score = model.bias[label] ?? 0;
    for (const [name, weight] of Object.entries(weights)) {
      score += weight * (features[name] ?? 0);
    }
    probabilities[label] = sigmoid(score);
  }
  let label = "";
  let best = -1;
  for (const candidate of [...model.labels].sort()) {
    const score = probabilities[candidate] ?? 0;
    if (score > best) {
      label = candidate;
      best = score;
    }
  }
  return { label, probabilities };
}

export async function loadClassifierModel(path: string): Promise<ClassifierModel> {
  const model = JSON.parse(await fs.readFile(path, "utf8")) as ClassifierModel;
  assertClassifierModel(model);
  return model;
}
