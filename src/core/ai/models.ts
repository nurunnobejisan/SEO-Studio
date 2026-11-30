/**
 * Central AI configuration — 100% self-hosted (Phase 3).
 *
 * There are only two execution paths:
 *   - `custom-model`: an OpenAI-compatible endpoint you own
 *     (`CUSTOM_MODEL_ENDPOINT`, normally `ml/serve/server.py`);
 *   - `deterministic`: the offline rules/hashing pipeline, which calls no model
 *     at all.
 *
 * `AI_MODE=self` (the default) tries the own model first and falls back to
 * deterministic. `AI_MODE=deterministic` disables the model call entirely.
 * Hosted LLM providers (Anthropic, Gemini, Groq, OpenRouter, Pollinations,
 * OpenAI, Perplexity) are deliberately absent — no request path can reach
 * them, even when their legacy env vars happen to be present.
 */

export type AiMode = "self" | "deterministic";
export type ProviderId = "custom-model" | "deterministic";

export interface ProviderModel {
  id: ProviderId;
  label: string;
  /** Model id sent to the endpoint (or the deterministic pipeline id). */
  model: string;
  /** Env var that overrides `model`. */
  envVar: string;
  /** Both paths are free of third-party spend. */
  free: true;
  /** Env vars that must be present for the path to be usable. */
  requires: string[];
}

export const DEFAULT_OWN_MODEL_ID = "seo-studio-unified";

/** Resolve `AI_MODE`; anything other than the literal `deterministic` means `self`. */
export function getAiMode(env: NodeJS.ProcessEnv = process.env): AiMode {
  return (env.AI_MODE ?? "").trim().toLowerCase() === "deterministic"
    ? "deterministic"
    : "self";
}

export function isDeterministicOnly(env: NodeJS.ProcessEnv = process.env): boolean {
  return getAiMode(env) === "deterministic";
}

/**
 * The resolved, self-hosted-only provider table in execution order.
 * No hosted provider is listed, so callers cannot accidentally select one.
 */
export function resolveProviderModels(env: NodeJS.ProcessEnv = process.env): ProviderModel[] {
  const models: ProviderModel[] = [
    {
      id: "custom-model",
      label: "Own model (self-hosted)",
      model: (env.CUSTOM_MODEL_ID ?? "").trim() || DEFAULT_OWN_MODEL_ID,
      envVar: "CUSTOM_MODEL_ID",
      free: true,
      requires: ["CUSTOM_MODEL_ENDPOINT"],
    },
    {
      id: "deterministic",
      label: "Deterministic (offline)",
      model: "deterministic",
      envVar: "AI_MODE",
      free: true,
      requires: [],
    },
  ];
  return isDeterministicOnly(env) ? models.filter((m) => m.id === "deterministic") : models;
}

/** Model id for a self-hosted provider. Unknown ids resolve to an empty string. */
export function modelFor(id: string, env: NodeJS.ProcessEnv = process.env): string {
  return resolveProviderModels(env).find((provider) => provider.id === id)?.model ?? "";
}

/** Both supported paths avoid third-party spend. */
export function isFreeProvider(id: string): boolean {
  return id === "custom-model" || id === "deterministic";
}

/** Providers in execution order: own model, then deterministic (self mode only). */
export function freeProviderOrder(env: NodeJS.ProcessEnv = process.env): ProviderId[] {
  return resolveProviderModels(env).map((provider) => provider.id);
}

/** Alias with an explicit self-hosted name for new call sites. */
export function selfHostedProviderOrder(env: NodeJS.ProcessEnv = process.env): ProviderId[] {
  return freeProviderOrder(env);
}
