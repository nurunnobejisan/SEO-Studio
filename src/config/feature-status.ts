import modelRegistryJson from "../../data/models/model_registry.json";
import { getAdapterCanaryPct, getAdapterMode } from "@/core/ai/adapter-mode";
import { isCustomModelConfigured, type ModelRegistryShape } from "@/core/ai/custom-model";
import { isClaudeConfigured } from "@/core/claude";
import { isGoogleConfigured } from "@/core/google";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  FEATURE_STATUS_CATALOG,
  type EvaluatedFeatureStatus,
  type FeatureRegistryMetadata,
  type FeatureStatus,
} from "./feature-status-types";

export type { EvaluatedFeatureStatus, FeatureRegistryMetadata, FeatureStatus };

export interface FeatureDefinition extends FeatureRegistryMetadata {
  healthCheck?: () => Promise<boolean>;
}

/**
 * Checks whether the fine-tuned adapter is both actively routed (`on` or
 * `canary > 0`) AND backed by a promoted `"ready"` model in `model_registry.json`
 * plus a valid `CUSTOM_MODEL_ENDPOINT`.
 */
export function isFineTunedModelPromotedAndActive(
  env: Record<string, string | undefined> = process.env,
  registry: ModelRegistryShape = modelRegistryJson
): boolean {
  const mode = getAdapterMode(env);
  const routingActive = mode === "on" || (mode === "canary" && getAdapterCanaryPct(env) > 0);
  if (!routingActive) return false;

  const activeId = (registry.activeModelId ?? "").trim();
  if (!activeId) return false;

  const activeEntry = registry.models?.find(
    (entry) => entry.modelId === activeId && entry.status === "ready"
  );
  if (!activeEntry) return false;

  return isCustomModelConfigured(env);
}

const HEALTH_CHECKS: Record<string, () => Promise<boolean>> = {
  "ai-engine": async () => isClaudeConfigured(),
  "fine-tuned-adapter": async () => isFineTunedModelPromotedAndActive(),
  "gsc-integration": async () => isGoogleConfigured(),
  "durable-storage": async () => isSupabaseConfigured(),
};

export const FEATURE_STATUS_REGISTRY: readonly FeatureDefinition[] = FEATURE_STATUS_CATALOG.map(
  (entry) => ({
    ...entry,
    ...(HEALTH_CHECKS[entry.id] ? { healthCheck: HEALTH_CHECKS[entry.id] } : {}),
  })
);

export async function evaluateFeatureDefinition(
  feature: FeatureDefinition
): Promise<EvaluatedFeatureStatus> {
  if (!feature.healthCheck) {
    return {
      id: feature.id,
      label: feature.label,
      description: feature.description,
      declaredStatus: feature.status,
      effectiveStatus: feature.status,
      healthy: feature.status === "live",
      hasHealthCheck: false,
      href: feature.href,
    };
  }

  let healthy = false;
  let reason: string | undefined;
  try {
    healthy = await feature.healthCheck();
    if (!healthy) {
      reason = "Health check returned false for current configuration.";
    }
  } catch (err) {
    healthy = false;
    reason = err instanceof Error ? err.message : "Health check failed.";
  }

  const effectiveStatus: FeatureStatus =
    feature.status === "live" && !healthy
      ? feature.fallbackStatus ?? "beta"
      : feature.status;

  return {
    id: feature.id,
    label: feature.label,
    description: feature.description,
    declaredStatus: feature.status,
    effectiveStatus,
    healthy,
    hasHealthCheck: true,
    href: feature.href,
    ...(reason ? { reason } : {}),
  };
}

export async function evaluateAllFeatureStatuses(
  registry: readonly FeatureDefinition[] = FEATURE_STATUS_REGISTRY
): Promise<EvaluatedFeatureStatus[]> {
  return Promise.all(registry.map((feature) => evaluateFeatureDefinition(feature)));
}

export async function getFeatureStatusMap(
  registry: readonly FeatureDefinition[] = FEATURE_STATUS_REGISTRY
): Promise<Record<string, EvaluatedFeatureStatus>> {
  const evaluated = await evaluateAllFeatureStatuses(registry);
  return Object.fromEntries(evaluated.map((item) => [item.id, item]));
}
