/**
 * Shared AI status labels for the UI (Phase 3).
 *
 * Import paths for wiring:
 *   `import { getAiStatusLabel, getAiSourceBadge } from "@/core/ai/status";`
 *
 * `getAiStatusLabel` returns exactly one of three strings; it never reports a
 * hosted provider. `getAiSourceBadge` labels a generation source.
 */

import { DEFAULT_OWN_MODEL_ID, getAiMode, type AiMode } from "./models.ts";
import type { GenerationSource } from "./custom-model.ts";

export type AiStatusLabel =
  | `AI: Own model (${string}) · online`
  | "AI: Own model · offline — deterministic mode"
  | "AI: Deterministic only";

export interface AiStatusSnapshot {
  mode: AiMode;
  /** Resolved `CUSTOM_MODEL_ID`; only used for the online label. */
  modelId?: string;
  /** True only after a green `/health` probe of the own model. */
  online?: boolean;
}

/**
 * Status label helper. With no argument it reads `AI_MODE` / `CUSTOM_MODEL_ID`
 * from env and assumes the model is offline (no health probe is performed).
 */
export function getAiStatusLabel(
  snapshot?: AiStatusSnapshot,
  env: Record<string, string | undefined> = process.env,
): AiStatusLabel {
  const mode = snapshot?.mode ?? getAiMode(env as NodeJS.ProcessEnv);
  if (mode === "deterministic") return "AI: Deterministic only";
  if (!snapshot?.online) return "AI: Own model · offline — deterministic mode";
  const model = (snapshot.modelId ?? env.CUSTOM_MODEL_ID ?? "").trim() || DEFAULT_OWN_MODEL_ID;
  return `AI: Own model (${model}) · online`;
}

/** Short badge for a generated result's true source. */
export function getAiSourceBadge(source: GenerationSource): "Own model" | "Deterministic" {
  return source === "own-model" ? "Own model" : "Deterministic";
}
