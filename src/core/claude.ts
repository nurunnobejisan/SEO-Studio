/**
 * Shared drafting entry point — self-hosted only (Phase 3).
 *
 * `generateClaudeText` keeps its historical name so the 20+ task modules do
 * not need changing, but it now runs exactly one chain:
 *   own model (when configured, healthy and enabled) -> deterministic.
 * No hosted provider (Anthropic, Gemini, Groq, OpenRouter, Pollinations,
 * OpenAI, Perplexity) is contacted, regardless of ambient env keys.
 */

import "server-only";
import { formatTrainingContext } from "@/core/training";
import { modelFor } from "@/core/ai/models";
import { getAiStatusLabel } from "@/core/ai/status";
import { gateOutput } from "@/core/ai/output-gates";
import {
  getCustomModelSettings,
  runOwnModelTask,
  type GeneratedText,
  type GenerationSource,
} from "@/core/ai/custom-model";
import {
  computeCanaryBucket,
  getAdapterCanaryPct,
  getAdapterMode,
  shouldRouteCanary,
  type AdapterMode,
} from "@/core/ai/adapter-mode";
import { classifyTask, V1_ADAPTER_TASKS } from "../../ai/router";
import type { TaskKind } from "../../ai/types";

export {
  V1_ADAPTER_TASKS,
  computeCanaryBucket,
  getAdapterCanaryPct,
  getAdapterMode,
  shouldRouteCanary,
  type AdapterMode,
};

export interface AdapterLatencySummary {
  count: number;
  totalMs: number;
  lastMs: number;
}

const gateCounters = new Map<string, number>();
const adapterLatencies = new Map<string, AdapterLatencySummary>();

function incrementGateCounter(key: string): void {
  gateCounters.set(key, (gateCounters.get(key) ?? 0) + 1);
}

function recordLatencyMetric(key: string, durationMs: number): void {
  const safeMs = Math.max(0, Math.round(durationMs));
  const prev = adapterLatencies.get(key) ?? { count: 0, totalMs: 0, lastMs: 0 };
  adapterLatencies.set(key, {
    count: prev.count + 1,
    totalMs: prev.totalMs + safeMs,
    lastMs: safeMs,
  });
}

export function getAdapterGateCounters(): Record<string, number> {
  return Object.fromEntries(gateCounters.entries());
}

export function getAdapterLatencyStats(): Record<string, AdapterLatencySummary> {
  return Object.fromEntries(
    Array.from(adapterLatencies.entries(), ([k, v]) => [k, { ...v }]),
  );
}

export function resetAdapterGateCounters(): void {
  gateCounters.clear();
  adapterLatencies.clear();
}

function recordGateCounters(
  task: TaskKind,
  provider: string,
  failures: readonly string[],
): void {
  if (failures.length === 0) {
    incrementGateCounter(`${task}|${provider}|pass`);
    return;
  }
  incrementGateCounter(`${task}|${provider}|fail`);
  for (const code of failures) {
    incrementGateCounter(`${task}|${provider}|code:${code}`);
  }
}

/** Pinned temperature for all grounded SEO/GEO drafting calls. */
export const CLAUDE_TEMPERATURE = 0.2 as const;

/** Model id reported to legacy call sites; always the self-hosted model id. */
export const DEFAULT_CLAUDE_MODEL = modelFor("custom-model");

/**
 * Legacy flag kept for callers/tests. Hosted keyless AI is removed, so this is
 * always false even if the old env var is present.
 */
export function isFreeOnlineAiEnabled(): boolean {
  return false;
}

/** One of the three exact self-hosted status labels. */
export function getActiveAiProviderLabel(): string {
  return getAiStatusLabel();
}

/**
 * The deterministic path is always available, so drafting tasks stay usable
 * with no env configuration at all.
 */
export function isClaudeConfigured(): boolean {
  return true;
}

export interface GenerateTextOptions {
  system: string;
  prompt: string;
  maxTokens?: number;
  taskId?: string;
  task?: TaskKind;
  brand?: string;
  propertyId?: string;
  requestId?: string;
}

function onAttempt(opts: GenerateTextOptions, task: TaskKind) {
  return (info: {
    mode: AdapterMode;
    source: GenerationSource;
    latencyMs: number;
    failures: string[];
  }): void => {
    const { model } = getCustomModelSettings();
    const provider = `seo-studio-tuned:${model}`;
    recordGateCounters(task, provider, info.failures);
    recordLatencyMetric(`${task}|${info.mode}|adapter`, info.latencyMs);
    if (info.mode === "shadow") {
      incrementGateCounter(
        `${task}|shadow|adapter:${info.source === "own-model" ? "pass" : "fail"}`,
      );
    }
    if (info.mode === "canary") {
      incrementGateCounter(
        `${task}|canary|routed:${info.source === "own-model" ? "adapter" : "deterministic"}`,
      );
    }
  };
}

/** Return the generated text and its true source (`own-model` or deterministic). */
export async function generateClaudeTextWithSource(
  opts: GenerateTextOptions,
): Promise<GeneratedText> {
  const trainingAppendix = await formatTrainingContext(opts.taskId);
  const fullSystem = `${opts.system}${trainingAppendix}`;
  const task = opts.task;
  const started = Date.now();
  const result = await runOwnModelTask({
    system: fullSystem,
    prompt: opts.prompt,
    maxTokens: opts.maxTokens ?? 2048,
    temperature: CLAUDE_TEMPERATURE,
    task,
    brand: opts.brand,
    propertyId: opts.propertyId,
    requestId: opts.requestId,
    ...(task ? { onAttempt: onAttempt(opts, task) } : {}),
  });

  if (task) {
    const gate = gateOutput(task, result.text, { prompt: opts.prompt, brand: opts.brand });
    incrementGateCounter(
      `${task}|deterministic:${gate.ok ? "pass" : "fail"}`,
    );
    recordLatencyMetric(`${task}|deterministic`, Math.max(0, Date.now() - started));
  }
  return result;
}

/** Name retained for all existing task modules; returns the generated text. */
export async function generateClaudeText(opts: GenerateTextOptions): Promise<string> {
  return (await generateClaudeTextWithSource(opts)).text;
}

/** Diagnostics: is the own model eligible for one of the allow-listed tasks? */
export function isOwnModelEligible(task: TaskKind | undefined): boolean {
  return Boolean(task && V1_ADAPTER_TASKS.includes(task) && classifyTask(task) === "tier1");
}
