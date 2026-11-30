/**
 * Self-hosted own-model client (`CUSTOM_MODEL_*`). Phase 3.
 *
 * The only model call in the application: an OpenAI-compatible
 * `/v1/chat/completions` endpoint you control (normally `ml/serve/server.py`).
 * There is no hosted-provider chain to fall through to — every failure returns
 * a deterministic, grounded result with `source: "deterministic"`.
 *
 * Security (docs/PLATFORM_RUNTIME.md):
 * - the endpoint is read from env only, never from a request body;
 * - the URL passes the SSRF guard at call time and every request goes through
 *   the host-allowlisted DNS-aware `allowlistedFetch`;
 * - loopback is accepted only in development and only when the URL is exactly
 *   `CUSTOM_MODEL_ENDPOINT`; production SSRF checks are unchanged;
 * - `GET /health` is cached for 60s and must be green before a completion.
 *
 * Standard library + existing app utilities only; no new dependencies.
 */

import { z } from "zod";
import modelRegistryJson from "../../../data/models/model_registry.json";
import { isSafeEmbeddingsEndpoint } from "../../../ai/rag/embedder.ts";
import { assertOutboundHostAllowed } from "../../lib/security/egress.ts";
import { getAiMode } from "./models.ts";
import {
  getAdapterCanaryPct,
  getAdapterMode,
  shouldRouteCanary,
  type AdapterMode,
} from "./adapter-mode.ts";
import { gateOutput } from "./output-gates.ts";
import type { TaskKind } from "../../../ai/types.ts";

export interface RegistryEntryShape {
  modelId?: string;
  baseModel?: string;
  status?: string;
}

export interface ModelRegistryShape {
  activeModelId?: string | null;
  models?: RegistryEntryShape[];
}

/**
 * Returns false when `modelId` refers to a retired Gemini 1.5 Flash model or
 * matches any registry entry whose `status` is not `"ready"`.
 */
export function isRegistryModelSelectable(
  modelId: string,
  registry: ModelRegistryShape = modelRegistryJson,
): boolean {
  const trimmed = modelId.trim();
  if (!trimmed) return false;
  if (/^gemini-1\.5-flash/i.test(trimmed)) return false;

  const entry = registry.models?.find((m) => m.modelId === trimmed);
  if (entry) {
    return entry.status === "ready";
  }
  return true;
}

/** Thrown for low-level own-model failures: config, guard, HTTP or shape. */
export class CustomModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomModelError";
  }
}

export type GenerationSource = "own-model" | "deterministic";

export interface GeneratedText {
  text: string;
  source: GenerationSource;
}

export interface CustomModelSettings {
  /** Trimmed endpoint; empty string when unset. */
  endpoint: string;
  /** Model id sent in the request body. */
  model: string;
  /** Optional bearer token for the self-hosted gateway. */
  apiKey?: string;
}

/** Read `CUSTOM_MODEL_*` from the environment (all optional). */
export function getCustomModelSettings(
  env: Record<string, string | undefined> = process.env,
): CustomModelSettings {
  const endpoint = (env.CUSTOM_MODEL_ENDPOINT ?? "").trim();
  const model = (env.CUSTOM_MODEL_ID ?? "").trim() || "seo-studio-unified";
  const apiKey = (env.CUSTOM_MODEL_API_KEY ?? "").trim();
  return { endpoint, model, ...(apiKey ? { apiKey } : {}) };
}

/** SSRF guard with the dev-only exact loopback allowance. */
export function isSafeModelEndpoint(
  endpoint: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isSafeEmbeddingsEndpoint(endpoint, { devLoopbackUrl: env.CUSTOM_MODEL_ENDPOINT, env });
}

/**
 * True only when an endpoint is set **and** it passes the SSRF guard — an
 * unsafe endpoint reports as unconfigured so callers never attempt a call.
 */
export function isCustomModelConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (getAiMode(env as NodeJS.ProcessEnv) === "deterministic") return false;
  const { endpoint, model } = getCustomModelSettings(env);
  return (
    endpoint.length > 0 &&
    isSafeModelEndpoint(endpoint, env) &&
    isRegistryModelSelectable(model)
  );
}

/* --------------------------------------------------------------- health ---- */

export interface OwnModelHealth {
  ok: boolean;
  green: boolean;
  checkedAt: string;
  latencyMs: number | null;
  endpoint: string;
  modelServable: boolean | null;
  reason?: string;
}

let healthCache: { endpoint: string; at: number; value: OwnModelHealth } | null = null;
export const OWN_MODEL_HEALTH_TTL_MS = 60_000;
export const OWN_MODEL_TIMEOUT_MS = 20_000;

export function clearOwnModelHealthCache(): void {
  healthCache = null;
}

/** Derive the gateway health URL from a chat-completions URL. */
export function healthUrlFor(endpoint: string): string {
  const url = new URL(endpoint);
  let path = url.pathname.replace(/\/+$/, "");
  if (path.endsWith("/chat/completions")) {
    path = path.slice(0, -"/chat/completions".length);
  } else if (path === "/v1/chat/completions") {
    path = "";
  }
  if (path.endsWith("/v1")) path = path.slice(0, -3);
  url.pathname = `${path}/health`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

interface FetchLike {
  (url: string, init?: RequestInit): Promise<Response>;
}

/** Applies the same timeout to injected test transports and real fetches. */
function withTimeout(signal: AbortSignal | null | undefined, timeoutMs: number): AbortSignal {
  const deadline = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, deadline]) : deadline;
}

async function guardedFetch(
  url: string,
  init: RequestInit,
  options: { fetchImpl?: FetchLike; env: Record<string, string | undefined>; timeoutMs?: number },
): Promise<Response> {
  // The allowlist is checked even for injected test transports, so no module
  // can route a model request to a hosted API by swapping fetch.
  assertOutboundHostAllowed(url, { env: options.env });
  // An injected transport is for tests only. Production must take the
  // DNS-aware, redirect-checked allowlistedFetch path below.
  const fetchImpl = options.fetchImpl;
  if (fetchImpl) {
    return fetchImpl(url, {
      ...init,
      signal: withTimeout(init.signal, options.timeoutMs ?? OWN_MODEL_TIMEOUT_MS),
    });
  }
  const { allowlistedFetch } = await import("../../lib/security/egress.ts");
  const result = await allowlistedFetch(url, init, {
    timeoutMs: options.timeoutMs ?? OWN_MODEL_TIMEOUT_MS,
    maxRedirects: 0,
    env: options.env,
    allowDevLoopbackUrl: options.env.CUSTOM_MODEL_ENDPOINT?.trim(),
  });
  return result.response;
}

export interface HealthOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: FetchLike;
  /** Bypass the 60s cache and probe the endpoint now. */
  force?: boolean;
}

/**
 * GET `/health` with a 60s cache. A green result requires HTTP 200 and
 * `{ ok: true }` with no explicit `upstreamConfigured: false`.
 */
export async function getOwnModelHealth(options: HealthOptions = {}): Promise<OwnModelHealth> {
  const env = options.env ?? process.env;
  const settings = getCustomModelSettings(env);
  if (!settings.endpoint) {
    return {
      ok: false,
      green: false,
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      endpoint: "",
      modelServable: null,
      reason: "CUSTOM_MODEL_ENDPOINT is not set",
    };
  }
  if (!options.force && healthCache?.endpoint === settings.endpoint && Date.now() - healthCache.at < OWN_MODEL_HEALTH_TTL_MS) {
    return healthCache.value;
  }

  const url = healthUrlFor(settings.endpoint);
  const headers: Record<string, string> = {};
  if (settings.apiKey) headers.authorization = `Bearer ${settings.apiKey}`;
  const started = Date.now();
  let value: OwnModelHealth;
  try {
    const res = await guardedFetch(url, { method: "GET", headers }, {
      env,
      fetchImpl: options.fetchImpl,
      timeoutMs: OWN_MODEL_TIMEOUT_MS,
    });
    const data = res.ok ? ((await res.json().catch(() => ({}))) as Record<string, unknown>) : {};
    const green = res.ok && data.ok === true && data.upstreamConfigured !== false;
    const servable = Array.isArray(data.servableModels)
      ? (data.servableModels as unknown[]).map(String).includes(settings.model)
      : null;
    value = {
      ok: res.ok && data.ok === true,
      green,
      checkedAt: new Date().toISOString(),
      latencyMs: Math.max(0, Date.now() - started),
      endpoint: settings.endpoint,
      modelServable: servable,
      ...(green
        ? {}
        : { reason: res.ok ? "model gateway /health is not ready" : `gateway HTTP ${res.status}` }),
    };
  } catch (err) {
    value = {
      ok: false,
      green: false,
      checkedAt: new Date().toISOString(),
      latencyMs: Math.max(0, Date.now() - started),
      endpoint: settings.endpoint,
      modelServable: null,
      reason: (err as Error).message,
    };
  }
  if (!options.fetchImpl) {
    healthCache = { endpoint: settings.endpoint, at: Date.now(), value };
  }
  return value;
}

/** Force a fresh health probe (used by the settings page status endpoint). */
export function checkOwnModelHealth(options: HealthOptions = {}): Promise<OwnModelHealth> {
  return getOwnModelHealth({ ...options, force: true });
}

/* ------------------------------------------------------------ completion ---- */

export interface CustomModelCallOptions {
  system: string;
  prompt: string;
  maxTokens: number;
  /** Defaults to the pinned drafting temperature (0.2). */
  temperature?: number;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
  /** Task kind — JSON-mode tasks are zod + output-gate validated. */
  task?: TaskKind;
  brand?: string;
  fetchImpl?: FetchLike;
  healthFetchImpl?: FetchLike;
  /** Skip the health cache check (used after an explicit fresh probe). */
  health?: OwnModelHealth;
}

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().min(1) }).partial().passthrough(),
      }).passthrough(),
    )
    .min(1),
});

const JSON_TASKS: ReadonlySet<TaskKind> = new Set(["schema_generation", "metadata_generation"]);

function stripFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

const schemaJson = z
  .object({
    "@context": z.string().optional(),
    "@type": z.union([z.string(), z.array(z.string())]),
    name: z.string().optional(),
  })
  .passthrough();

const metadataJson = z
  .object({
    title: z.string().optional(),
    metaDescription: z.string().optional(),
    proposedTitle: z.string().optional(),
    proposedMeta: z.string().optional(),
    rows: z
      .array(
        z.object({
          proposedTitle: z.string().optional(),
          proposedMeta: z.string().optional(),
          title: z.string().optional(),
          metaDescription: z.string().optional(),
        }).passthrough(),
      )
      .optional(),
  })
  .passthrough()
  .refine(
    (value) =>
      Boolean(value.title || value.proposedTitle || value.rows?.length) &&
      Boolean(value.metaDescription || value.proposedMeta || value.rows?.length),
    { message: "missing title or meta description" },
  );

export type OutputValidation =
  | { success: true; data: string }
  | { success: false; reason: string };

/** Validate a model response with zod and the existing deterministic gates. */
export function validateModelOutput(
  text: string,
  task: TaskKind | undefined,
  prompt: string,
  brand?: string,
): OutputValidation {
  if (!task || !JSON_TASKS.has(task)) return { success: true, data: text };
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFences(text));
  } catch {
    return { success: false, reason: "invalid JSON output" };
  }
  const shape = task === "schema_generation" ? schemaJson.safeParse(parsed) : metadataJson.safeParse(parsed);
  if (!shape.success) {
    return { success: false, reason: shape.error.issues.map((issue) => issue.message).join(", ") };
  }
  const gate = gateOutput(task, text, { prompt, brand });
  if (!gate.ok) return { success: false, reason: `gate failed: ${gate.failures.join(", ")}` };
  return { success: true, data: text };
}

/**
 * Low-level OpenAI-compatible POST. Throws `CustomModelError` so callers can
 * record a reason; 20s timeout, 1 retry on network/5xx failures.
 */
export async function requestCompletion(opts: CustomModelCallOptions): Promise<string> {
  const env = opts.env ?? process.env;
  const settings = getCustomModelSettings(env);
  if (!settings.endpoint) {
    throw new CustomModelError("CUSTOM_MODEL_ENDPOINT is not set");
  }
  if (!isSafeModelEndpoint(settings.endpoint, env)) {
    throw new CustomModelError(
      `CUSTOM_MODEL_ENDPOINT failed the SSRF guard (no private hosts in production): ${settings.endpoint}`,
    );
  }
  if (!isRegistryModelSelectable(settings.model)) {
    throw new CustomModelError(
      `Model '${settings.model}' is retired or not ready in model_registry.json and cannot be selected.`,
    );
  }

  const headers: Record<string, string> = { "content-type": "application/json" };
  if (settings.apiKey) headers.authorization = `Bearer ${settings.apiKey}`;
  const jsonMode = Boolean(opts.task && JSON_TASKS.has(opts.task));
  const body = JSON.stringify({
    model: settings.model,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.prompt },
    ],
    ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
  });

  let lastError = "unknown error";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await guardedFetch(settings.endpoint, { method: "POST", headers, body }, {
        env,
        fetchImpl: opts.fetchImpl,
        timeoutMs: opts.timeoutMs ?? OWN_MODEL_TIMEOUT_MS,
      });
      if (!res.ok) {
        lastError = `own-model endpoint HTTP ${res.status}`;
        if (res.status < 500) break;
        continue;
      }
      const parsed = completionSchema.safeParse(await res.json().catch(() => null));
      if (!parsed.success) throw new CustomModelError("own-model endpoint returned no assistant content");
      return parsed.data.choices[0]!.message.content!;
    } catch (err) {
      lastError = (err as Error).message;
      if (err instanceof CustomModelError) break;
    }
  }
  throw new CustomModelError(lastError);
}

/* ------------------------------------------------------ deterministic ---- */

function cleanFacts(prompt: string): string {
  return prompt.replace(/\s+/g, " ").replace(/[{}[\]<>]/g, "").trim().slice(0, 220);
}

function extractBrand(prompt: string, brand?: string): string {
  if (brand?.trim()) return brand.trim().slice(0, 60);
  const quoted = prompt.match(/"brand"\s*:\s*"([^"]+)"/i)?.[1];
  if (quoted?.trim()) return quoted.trim().slice(0, 60);
  const labelled = prompt.match(/(?:^|\n)[-\s]*brand\s*:\s*([^\n(]+)/i)?.[1];
  return labelled?.trim().slice(0, 60) ?? "";
}

/** Deterministic, grounded text. No model call and no invented measurements. */
export function deterministicText(opts: {
  task?: TaskKind;
  prompt: string;
  brand?: string;
}): string {
  const facts = cleanFacts(opts.prompt);
  const brand = extractBrand(opts.prompt, opts.brand);
  if (opts.task === "schema_generation") {
    const name = brand || facts.split(/[.|\n]/)[0]?.trim().slice(0, 60) || "Independent";
    const type = /hotel|lodging|restaurant|resort/i.test(opts.prompt) ? "Hotel" : "Organization";
    return JSON.stringify({ "@context": "https://schema.org", "@type": type, name });
  }
  if (opts.task === "metadata_generation") {
    const subject = brand || "Independent";
    const title = `${subject} — Key facts and next steps`.slice(0, 55);
    const description = `Grounded summary of ${subject}: ${facts}`.slice(0, 135);
    return JSON.stringify({ title, metaDescription: description });
  }
  return `Deterministic mode: no model was called. Grounded source facts: ${facts || "none supplied"}.`;
}

/** Always returns a usable result tagged with its true source. */
export async function callCustomModel(opts: CustomModelCallOptions): Promise<GeneratedText> {
  const env = opts.env ?? process.env;
  const fallback = (): GeneratedText => ({
    text: deterministicText({ task: opts.task, prompt: opts.prompt, brand: opts.brand }),
    source: "deterministic",
  });
  if (!isCustomModelConfigured(env)) return fallback();

  try {
    const health =
      opts.health ??
      (await getOwnModelHealth({ env, fetchImpl: opts.healthFetchImpl ?? opts.fetchImpl }));
    if (!health.green) return fallback();
    const text = await requestCompletion(opts);
    const validated = validateModelOutput(text, opts.task, opts.prompt, opts.brand);
    if (!validated.success) return fallback();
    return { text: validated.data, source: "own-model" };
  } catch {
    // Never surface third-party fallbacks; deterministic is the only fallback.
    return fallback();
  }
}

/* ------------------------------------------------------------ rollout ---- */

export interface OwnModelRunOptions extends CustomModelCallOptions {
  propertyId?: string;
  requestId?: string;
  /** Observability hook for gate counters/latency; never receives prompt text. */
  onAttempt?: (info: {
    mode: AdapterMode;
    source: GenerationSource;
    latencyMs: number;
    failures: string[];
  }) => void;
}

function deterministicResult(opts: OwnModelRunOptions): GeneratedText {
  return {
    text: deterministicText({ task: opts.task, prompt: opts.prompt, brand: opts.brand }),
    source: "deterministic",
  };
}

/**
 * Apply `AI_MODE` and `AI_ADAPTER_MODE` and return the source that actually
 * produced the text. `deterministic` mode never touches the network.
 */
export async function runOwnModelTask(opts: OwnModelRunOptions): Promise<GeneratedText> {
  const env = opts.env ?? process.env;
  const mode = getAdapterMode(env);
  const fallback = deterministicResult(opts);
  if (mode === "off" || getAiMode(env as NodeJS.ProcessEnv) === "deterministic" || !isCustomModelConfigured(env)) {
    return fallback;
  }

  const health =
    opts.health ?? (await getOwnModelHealth({ env, fetchImpl: opts.healthFetchImpl }));
  if (!health.green) return fallback;

  if (mode === "canary") {
    const seed = opts.propertyId || opts.requestId || "anonymous";
    if (!shouldRouteCanary(seed, getAdapterCanaryPct(env))) return fallback;
  }

  const started = Date.now();
  const result = await callCustomModel({ ...opts, health });
  const latencyMs = Math.max(0, Date.now() - started);
  const failures: string[] = [];
  if (result.source !== "own-model") failures.push("transport_or_gate_failure");
  opts.onAttempt?.({ mode, source: result.source, latencyMs, failures });

  // Shadow evaluates the own model but never serves its text.
  if (mode === "shadow") return fallback;
  return result;
}
