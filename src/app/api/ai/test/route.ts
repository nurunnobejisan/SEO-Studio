import { NextResponse } from "next/server";
import { checkOwnModelHealth, getCustomModelSettings, runOwnModelTask } from "@/core/ai/custom-model";
import { getAiMode } from "@/core/ai/models";
import { getAiSourceBadge, getAiStatusLabel } from "@/core/ai/status";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Runs one tiny, fixed prompt through the SAME self-hosted chain used by
 * drafting tasks: own model (only when configured and healthy) -> deterministic.
 * No user text is sent, no hosted provider is contacted, and the response
 * reports the true source badge. Safe with no env configuration.
 */
export async function POST() {
  const started = Date.now();
  // Fresh probe so the settings page reflects the current endpoint health.
  const health = await checkOwnModelHealth();
  const result = await runOwnModelTask({
    system: "Reply with the single word: ready.",
    prompt: "Ping",
    maxTokens: 16,
  });
  const latencyMs = Math.max(0, Date.now() - started);
  const mode = getAiMode();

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
        modelId: getCustomModelSettings().model,
        online: result.source === "own-model",
      }),
    },
    { headers: NO_STORE },
  );
}
