export type AiEngineState = "loading" | "ready" | "not_configured" | "error";

export interface AiEngineStatus {
  state: AiEngineState;
  /** Human label from the status endpoint; for self-hosted mode this is a full status line. */
  provider: string;
  activeRules: number;
  providerIsFreeOnline: boolean;
  loaded: boolean;
}

export interface AiTrainingStatusResponse {
  provider?: string;
  providerIsFreeOnline?: boolean;
  activeRulesCount?: number;
  rulesCount?: number;
}

export const AI_STATUS_FETCH_TIMEOUT_MS = 8_000;

/**
 * Resolves an AI status payload into the shell status model. Self-hosted status
 * endpoints may return `label`/`mode`/`online`; legacy `/api/ai-training`
 * payloads return `provider`/`providerIsFreeOnline`.
 */
export function resolveAiStatusFromPayload(payload: unknown): AiEngineStatus {
  const body = payload as Record<string, unknown> | null;
  const provider =
    typeof body?.statusLabel === "string"
      ? body.statusLabel
      : typeof body?.label === "string"
        ? body.label
        : typeof body?.provider === "string"
          ? body.provider
          : "";
  const providerIsFreeOnline = body?.providerIsFreeOnline === true;
  const activeRules =
    typeof body?.activeRulesCount === "number" && Number.isFinite(body.activeRulesCount)
      ? Math.max(0, Math.floor(body.activeRulesCount))
      : 0;

  const mode = typeof body?.mode === "string" ? body.mode : "";
  const healthObj =
    body?.health && typeof body.health === "object" ? (body.health as Record<string, unknown>) : null;
  const online = body?.online === true || healthObj?.green === true;
  const configured =
    mode === "deterministic"
      ? true
      : mode === "self"
        ? online || body?.sourceBadge === "Deterministic"
        : provider !== "Not Configured" && provider !== "Signed out";
  const isError = body?.state === "error";

  return {
    state: isError ? "error" : configured ? "ready" : "not_configured",
    provider,
    activeRules,
    providerIsFreeOnline,
    loaded: true,
  };
}

/**
 * Canonical B6 label. Also exported for tests and for the AI agent's own code
 * if it wants to import it; keep the exact strings stable.
 */
export function formatAiStatusLabel(opts: {
  mode: "self" | "deterministic";
  online: boolean;
  modelId?: string | null;
}): string {
  if (opts.mode === "deterministic") return "AI: Deterministic only";
  const model = opts.modelId?.trim() || "custom";
  return opts.online
    ? `AI: Own model (${model}) · online`
    : "AI: Own model · offline — deterministic mode";
}

export async function fetchAiEngineStatus(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = AI_STATUS_FETCH_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<AiEngineStatus> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    // Prefer the new self-hosted status endpoint; fall back to ai-training for
    // compatibility while the AI agent lands.
    let res = await fetchImpl("/api/ai/status", {
      cache: "no-store",
      signal: controller.signal,
    }).catch(() => null);
    if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
    if (!res || res.status === 404) {
      res = await fetchImpl("/api/ai-training", {
        cache: "no-store",
        signal: controller.signal,
      });
    }
    if (!res.ok) {
      throw new Error(`AI status request failed (${res.status})`);
    }
    const payload = (await res.json()) as unknown;
    return resolveAiStatusFromPayload(payload);
  } catch {
    return {
      state: "error",
      provider: "",
      activeRules: 0,
      providerIsFreeOnline: false,
      loaded: true,
    };
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onAbort);
  }
}
