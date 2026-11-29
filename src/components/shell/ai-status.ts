/**
 * Pure helpers for the shell's AI-engine status indicator.
 *
 * Kept free of React so the derivation can be unit-tested in node and so the
 * shell always lands on a terminal state — never an indefinite "Checking...".
 */

export type AiEngineState = "loading" | "ready" | "not_configured" | "error";

export interface AiEngineStatus {
  provider: string;
  activeRules: number;
  providerIsFreeOnline: boolean;
  /** True once the status request has settled (success OR failure). */
  loaded: boolean;
  state: AiEngineState;
}

/** Shape of GET /api/ai-training for both public and operator sessions. */
export interface AiTrainingStatusResponse {
  provider?: string;
  providerIsFreeOnline?: boolean;
  /** Public + operator responses: count of active rules (rule text withheld publicly). */
  activeRulesCount?: number;
  /** Operator responses only. */
  rules?: Array<{ active: boolean }>;
}

export const NOT_CONFIGURED_LABEL = "Not Configured";

/** How long the shell waits for /api/ai-training before showing "offline". */
export const AI_STATUS_TIMEOUT_MS = 8000;

export const INITIAL_AI_STATUS: AiEngineStatus = {
  provider: "",
  activeRules: 0,
  providerIsFreeOnline: false,
  loaded: false,
  state: "loading",
};

/** Status after a successful (HTTP 2xx) /api/ai-training response. */
export function deriveAiEngineStatus(data: AiTrainingStatusResponse): AiEngineStatus {
  const provider = data.provider?.trim() || NOT_CONFIGURED_LABEL;
  const activeRules =
    typeof data.activeRulesCount === "number"
      ? data.activeRulesCount
      : (data.rules ?? []).filter((r) => r.active).length;

  return {
    provider,
    activeRules,
    providerIsFreeOnline: data.providerIsFreeOnline === true,
    loaded: true,
    state: provider === NOT_CONFIGURED_LABEL ? "not_configured" : "ready",
  };
}

/** Status after a failed, non-2xx or timed-out request. Keeps the last known rule count. */
export function failedAiEngineStatus(previous: AiEngineStatus): AiEngineStatus {
  return {
    ...previous,
    provider: previous.state === "ready" ? previous.provider : "",
    loaded: true,
    state: "error",
  };
}

/** Short human label for the shell footer. */
export function aiStatusLabel(status: AiEngineStatus): string {
  switch (status.state) {
    case "loading":
      return "AI: checking";
    case "ready":
      return `AI: ${status.provider}`;
    case "not_configured":
      return "AI: not configured";
    case "error":
      return "AI: offline";
  }
}
