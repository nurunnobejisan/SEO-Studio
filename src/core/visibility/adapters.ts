/**
 * Visibility provider adapters — self-hosted only (Phase 3).
 *
 * No hosted AI-engine query is ever made: ChatGPT, Claude, Perplexity and
 * Gemini are reported as `unavailable` with an import-from-CSV reason, and
 * Google AI Overviews remains unavailable because no official API exists.
 * Every provider is `isConfigured() === false`, so `runVisibilityTracker`
 * records honest, measured-only "unavailable" rows instead of calling an API.
 *
 * Citation data enters the app through CSV import (see the visibility route
 * contract in `src/app/api/visibility/route.ts`), never through a hosted
 * provider request.
 */

import type { BuyerPrompt, PromptSet, ProviderAnswer, ProviderId } from "./types.ts";
import { unavailableAnswer } from "./analyze.ts";

export interface QueryContext {
  promptSet: PromptSet;
  prompt: BuyerPrompt;
}

export interface ProviderAdapter {
  id: ProviderId;
  label: string;
  /** Legacy credential names, retained for diagnostics only — never read. */
  requires: string[];
  isConfigured(): boolean;
  unavailableReason(): string;
  estimatedCostUsd(): number;
  query(context: QueryContext): Promise<ProviderAnswer>;
}

const SELF_HOSTED_REASON =
  "Hosted AI-engine queries are disabled in self-hosted mode. Import citation data from CSV instead.";

function unavailableAdapter(
  id: ProviderId,
  label: string,
  requires: string[],
  reason: string,
): ProviderAdapter {
  return {
    id,
    label,
    requires,
    isConfigured: () => false,
    unavailableReason: () => reason,
    estimatedCostUsd: () => 0,
    query: async (context) => unavailableAnswer(id, context.prompt.id, reason, "unavailable"),
  };
}

export function createChatGptAdapter(): ProviderAdapter {
  return unavailableAdapter(
    "chatgpt",
    "ChatGPT (imported citation data)",
    ["OPENAI_API_KEY"],
    `${SELF_HOSTED_REASON} (Legacy credential: OPENAI_API_KEY)`,
  );
}

export function createClaudeAdapter(): ProviderAdapter {
  return unavailableAdapter(
    "claude",
    "Claude (imported citation data)",
    ["ANTHROPIC_API_KEY"],
    `${SELF_HOSTED_REASON} (Legacy credential: ANTHROPIC_API_KEY)`,
  );
}

export function createPerplexityAdapter(): ProviderAdapter {
  return unavailableAdapter(
    "perplexity",
    "Perplexity (imported citation data)",
    ["PERPLEXITY_API_KEY"],
    `${SELF_HOSTED_REASON} (Legacy credential: PERPLEXITY_API_KEY)`,
  );
}

export function createGeminiAdapter(): ProviderAdapter {
  return unavailableAdapter(
    "gemini",
    "Gemini (imported citation data)",
    ["GEMINI_API_KEY or GOOGLE_AI_API_KEY"],
    `${SELF_HOSTED_REASON} (Legacy credential: GEMINI_API_KEY / GOOGLE_AI_API_KEY)`,
  );
}

export function createAiOverviewsAdapter(): ProviderAdapter {
  return unavailableAdapter(
    "ai_overviews",
    "Google AI Overviews",
    [],
    "Google publishes no official AI Overviews API. Scraping is not permitted; import citation data from CSV instead.",
  );
}

const ADAPTERS: ProviderAdapter[] = [
  createChatGptAdapter(),
  createClaudeAdapter(),
  createPerplexityAdapter(),
  createGeminiAdapter(),
  createAiOverviewsAdapter(),
];

export function getProviderAdapters(): ProviderAdapter[] {
  return ADAPTERS;
}

export function adapterStatus(): Array<{
  id: ProviderId;
  label: string;
  configured: boolean;
  requires: string[];
  reason?: string;
  estimatedCostUsd: number;
}> {
  return ADAPTERS.map((adapter) => ({
    id: adapter.id,
    label: adapter.label,
    configured: adapter.isConfigured(),
    requires: adapter.requires,
    reason: adapter.isConfigured() ? undefined : adapter.unavailableReason(),
    estimatedCostUsd: adapter.estimatedCostUsd(),
  }));
}
