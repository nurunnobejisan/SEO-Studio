/**
 * Task router — self-hosted only (Phase 3).
 *
 * There are exactly two execution paths, in this order:
 *   1. `custom-model`: the operator-owned OpenAI-compatible endpoint;
 *   2. `deterministic`: the offline rules/hashing pipeline (no model call).
 *
 * Hosted providers (Anthropic, Gemini, Groq, OpenRouter, Pollinations,
 * OpenAI, Perplexity) are deliberately absent. `loadProviders` never reads
 * their env vars, so no task can be routed to them.
 */

import type { ProviderDescriptor, RouteDecision, TaskKind } from "./types.ts";
import { modelFor, type ProviderId } from "../src/core/ai/models.ts";
import { isCustomModelConfigured } from "../src/core/ai/custom-model.ts";

export const TIER1_TASKS: readonly TaskKind[] = [
  "structured_extraction",
  "metadata_generation",
  "metadata_generation_bn",
  "alt_text_generation",
  "schema_generation",
  "page_classification",
];

export const TIER2_TASKS: readonly TaskKind[] = [
  "semantic_reasoning",
  "rag_synthesis",
  "intent_mapping",
  "entity_gap_analysis",
];

/**
 * Tier 1 tasks that may use own-model JSON mode. Expansion requires beating
 * deterministic output on the frozen golden set (D-025).
 */
export const V1_ADAPTER_TASKS: readonly TaskKind[] = [
  "schema_generation",
  "metadata_generation",
];

export function isV1AdapterTask(task: TaskKind | undefined): task is TaskKind {
  return Boolean(task && V1_ADAPTER_TASKS.includes(task) && classifyTask(task) === "tier1");
}

/** Map a task kind to its tier. Unknown tasks default to Tier 1 (cheapest). */
export function classifyTask(task: TaskKind): "tier1" | "tier2" {
  return TIER2_TASKS.includes(task) ? "tier2" : "tier1";
}

/**
 * The self-hosted provider registry. The deterministic path is always
 * configured (it needs no credentials); the own model is configured only when
 * `CUSTOM_MODEL_ENDPOINT` is set, passes the SSRF guard and `AI_MODE` allows it.
 */
export function loadProviders(env: NodeJS.ProcessEnv = process.env): ProviderDescriptor[] {
  const ownConfigured = isCustomModelConfigured(env);
  const providers: ProviderDescriptor[] = [
    {
      id: "custom-model",
      label: "Own model (self-hosted)",
      tier: "tier1",
      model: modelFor("custom-model", env),
      configured: ownConfigured,
    },
    {
      id: "deterministic",
      label: "Deterministic (offline)",
      tier: "tier1",
      model: "deterministic",
      configured: true,
    },
  ];
  return providers;
}

const TIER_RATIONALE: Record<"tier1" | "tier2", string> = {
  tier1: "Structural/structured task — handled by the self-hosted own model where possible.",
  tier2: "Reasoning task — handled by the self-hosted own model where possible.",
};

function isSelfHostedId(id: string): id is ProviderId {
  return id === "custom-model" || id === "deterministic";
}

/**
 * Choose a provider for a task. The own model is preferred for every task;
 * the offline deterministic provider is the only fallback. Callers may pass
 * an explicit provider list (used by diagnostics/tests), but any unknown or
 * hosted provider id in that list is ignored.
 */
export function routeTask(
  task: TaskKind,
  providers: ProviderDescriptor[] = loadProviders(),
): RouteDecision {
  const tier = classifyTask(task);
  const selfHosted = providers.filter((p) => p.configured && isSelfHostedId(p.id));
  const primary =
    selfHosted.find((p) => p.id === "custom-model") ??
    selfHosted.find((p) => p.id === "deterministic") ??
    null;
  const fallback = selfHosted.filter((p) => p.id !== primary?.id);

  let rationale = TIER_RATIONALE[tier];
  if (primary?.id === "custom-model") {
    rationale = `${rationale} The own model is configured and handles this task.`;
  } else {
    rationale = `${rationale} No own model is available — the deterministic pipeline will be used.`;
  }

  return { task, tier, provider: primary, rationale, fallback };
}

/** Route every task kind in one pass (used for diagnostics and tests). */
export function routeAllTasks(
  providers: ProviderDescriptor[] = loadProviders(),
): Record<TaskKind, RouteDecision> {
  const tasks: TaskKind[] = [...TIER1_TASKS, ...TIER2_TASKS];
  const result = {} as Record<TaskKind, RouteDecision>;
  for (const task of tasks) {
    result[task] = routeTask(task, providers);
  }
  return result;
}
