export type AiEngineState = "loading" | "ready" | "not_configured" | "error";

export interface AiEngineStatus {
  state: AiEngineState;
  provider: string;
  activeRules: number;
  providerIsFreeOnline: boolean;
  loaded: boolean;
}

export interface AiTrainingStatusResponse {
  authenticated?: boolean;
  rulesCount?: number;
  activeRulesCount?: number;
  historyCount?: number;
  provider?: string;
  providerIsFreeOnline?: boolean;
  rules?: Array<{ active: boolean }>;
}

export const AI_STATUS_FETCH_TIMEOUT_MS = 8000;

export function formatShortCommitSha(commit?: string | null): string {
  const clean = (commit ?? "").trim();
  if (!clean || clean === "local") return "local";
  return clean.slice(0, 7);
}

export function resolveAiStatusFromPayload(tData: AiTrainingStatusResponse): AiEngineStatus {
  const provider = (tData.provider ?? "").trim() || "Not Configured";
  const activeRules =
    typeof tData.activeRulesCount === "number"
      ? tData.activeRulesCount
      : (tData.rules ?? []).filter((r) => r.active).length;
  const state: AiEngineState = provider === "Not Configured" ? "not_configured" : "ready";
  return {
    state,
    provider,
    activeRules,
    providerIsFreeOnline: tData.providerIsFreeOnline === true,
    loaded: true,
  };
}

export async function fetchAiEngineStatus(
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = AI_STATUS_FETCH_TIMEOUT_MS,
  signal?: AbortSignal,
  previousActiveRules: number = 0
): Promise<AiEngineStatus> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const res = await fetchImpl("/api/ai-training", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        state: "error",
        provider: "",
        activeRules: previousActiveRules,
        providerIsFreeOnline: false,
        loaded: true,
      };
    }
    const tData = (await res.json()) as AiTrainingStatusResponse;
    return resolveAiStatusFromPayload(tData);
  } catch {
    return {
      state: "error",
      provider: "",
      activeRules: previousActiveRules,
      providerIsFreeOnline: false,
      loaded: true,
    };
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", onParentAbort);
  }
}
