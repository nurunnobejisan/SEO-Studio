import { NextResponse } from "next/server";
import {
  checkOwnModelHealth,
  getCustomModelSettings,
  runOwnModelTask,
  type OwnModelHealth,
} from "@/core/ai/custom-model";
import { getAiMode } from "@/core/ai/models";
import { getAiSourceBadge, getAiStatusLabel } from "@/core/ai/status";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST() {

  const started = Date.now();
  const mode = getAiMode();
  const settings = getCustomModelSettings();
  // Deterministic mode must not even probe /health: no network, no model call.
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
      : await checkOwnModelHealth();
  const result = await runOwnModelTask({
    system: "Reply with the single word: ready.",
    prompt: "Ping",
    maxTokens: 16,
  });
  const latencyMs = Math.max(0, Date.now() - started);

  return NextResponse.json(
    {
      ok: result.text.length > 0,
      source: result.source,
      badge: getAiSourceBadge(result.source),
      text: result.text.slice(0, 240),
      latencyMs,
      health,
      statusLabel: getAiStatusLabel({
        mode,
        modelId: settings.model,
        online: result.source === "own-model",
      }),
    },
    { headers: NO_STORE },
  );
}
