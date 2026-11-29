import { NextResponse } from "next/server";
import {
  checkOwnModelHealth,
  getCustomModelSettings,
  runOwnModelTask,
  type OwnModelHealth,
} from "@/core/ai/custom-model";
import { getAiMode } from "@/core/ai/models";
import { getAiSourceBadge, getAiStatusLabel } from "@/core/ai/status";
import {
  isPublicDeterministicAiTestRoute,
  requireOperator,
} from "@/lib/security/operator";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Runs one tiny, fixed prompt through the SAME self-hosted chain used by
 * drafting tasks: own model (only when configured and healthy) -> deterministic.
 *
 * Zero-env: public, deterministic, no model/network call. As soon as an own
 * endpoint is configured in `self` mode this becomes an operator-only model
 * probe; middleware enforces the same rule, and this check also protects direct
 * route invocation in tests. `AI_MODE=deterministic` never probes the gateway.
 */
export async function POST(req: Request) {
  if (!isPublicDeterministicAiTestRoute(new URL(req.url).pathname, req.method)) {
    const auth = await requireOperator(req);
    if (!auth.ok) {
      return NextResponse.json(
        { error: { code: auth.code, message: auth.message } },
        { status: auth.status, headers: NO_STORE },
      );
    }
  }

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
