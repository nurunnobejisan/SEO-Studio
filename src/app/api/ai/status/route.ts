import { NextResponse } from "next/server";
import { getAdapterMode } from "@/core/ai/adapter-mode";
import {
  getCustomModelSettings,
  getOwnModelHealth,
  isCustomModelConfigured,
  type OwnModelHealth,
} from "@/core/ai/custom-model";
import { getAiMode } from "@/core/ai/models";
import { getAiSourceBadge, getAiStatusLabel } from "@/core/ai/status";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Non-sensitive AI configuration/status summary for the Settings → AI page.
 * No API key is returned; only the model id, endpoint host and health probes
 * from the operator-owned endpoint. Always safe with no env configuration.
 */
export async function GET() {
  const settings = getCustomModelSettings();
  const mode = getAiMode();
  const configured = isCustomModelConfigured();
  // Deterministic mode is offline: never probe the gateway, even when an
  // endpoint happens to be present in the environment.
  const health: OwnModelHealth =
    mode === "deterministic"
      ? {
          ok: false,
          green: false,
          checkedAt: new Date().toISOString(),
          latencyMs: null,
          endpoint: settings.endpoint,
          modelServable: null,
          reason: "AI_MODE=deterministic disables model probes",
        }
      : await getOwnModelHealth();
  const statusLabel = getAiStatusLabel({
    mode,
    modelId: settings.model,
    online: health.green,
  });
  let endpointHost: string | null = null;
  try {
    if (settings.endpoint) endpointHost = new URL(settings.endpoint).host;
  } catch {
    endpointHost = null;
  }

  return NextResponse.json(
    {
      mode,
      adapterMode: getAdapterMode(),
      model: settings.model,
      endpointHost,
      configured,
      health,
      lastLatencyMs: configured ? health.latencyMs : null,
      statusLabel,
      sourceBadge: getAiSourceBadge(health.green ? "own-model" : "deterministic"),
    },
    { headers: NO_STORE },
  );
}
