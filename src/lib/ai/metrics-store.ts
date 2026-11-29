/**
 * Operator-safe adapter metrics persistence (v2 WP6 follow-up, D-045).
 *
 * Only whitelisted metadata is written: task, provider, mode, gate failure
 * codes, latency and shadow agreement. Prompts, completions, URLs and client
 * identifiers are never accepted here. Supabase is the production store; a
 * bounded NDJSON file in the existing data dir is the local/dev fallback.
 */

import "server-only";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { seoStudioDataFile } from "@/lib/platform/data-dir";

export type AdapterMetricKind = "gate" | "latency" | "shadow";

export interface AdapterMetricInput {
  kind: AdapterMetricKind;
  task: string;
  provider: string;
  mode: string;
  failures?: readonly string[];
  latencyMs?: number;
  agree?: boolean;
}

export interface AdapterMetricRow {
  at: string;
  kind: AdapterMetricKind;
  task: string;
  provider: string;
  mode: string;
  failures: string[];
  latencyMs: number | null;
  agree: boolean | null;
}

export interface AdapterMetricSink {
  record(row: AdapterMetricRow): Promise<void>;
  read(limit: number): Promise<AdapterMetricRow[]>;
}

const METRICS_FILE = path.join("ai", "gate-metrics.jsonl");
const MAX_LOCAL_ROWS = 10_000;

/** Test seam; never set in production code. */
let overrideSink: AdapterMetricSink | null = null;
export function setAdapterMetricSink(sink: AdapterMetricSink | null): void {
  overrideSink = sink;
}

function toRow(input: AdapterMetricInput): AdapterMetricRow {
  return {
    at: new Date().toISOString(),
    kind: input.kind,
    task: String(input.task).slice(0, 80),
    provider: String(input.provider).slice(0, 120),
    mode: String(input.mode).slice(0, 20),
    failures: (input.failures ?? []).map((f) => String(f).slice(0, 80)),
    latencyMs:
      typeof input.latencyMs === "number" && Number.isFinite(input.latencyMs)
        ? Math.max(0, Math.round(input.latencyMs))
        : null,
    agree: typeof input.agree === "boolean" ? input.agree : null,
  };
}

function createSupabaseSink(): AdapterMetricSink {
  return {
    async record(row) {
      const { error } = await getSupabase().from("adapter_gate_metrics").insert({
        task: row.task,
        provider: row.provider,
        mode: row.mode,
        kind: row.kind,
        failures: row.failures,
        latency_ms: row.latencyMs,
        agree: row.agree,
        created_at: row.at,
      });
      if (error) throw new Error(`adapter metric write failed: ${error.message}`);
    },
    async read(limit) {
      const { data, error } = await getSupabase()
        .from("adapter_gate_metrics")
        .select("created_at,task,provider,mode,kind,failures,latency_ms,agree")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`adapter metric read failed: ${error.message}`);
      return (data ?? []).map((r) => ({
        at: String(r.created_at),
        kind: r.kind as AdapterMetricKind,
        task: String(r.task),
        provider: String(r.provider),
        mode: String(r.mode),
        failures: Array.isArray(r.failures) ? r.failures.map(String) : [],
        latencyMs: r.latency_ms === null ? null : Number(r.latency_ms),
        agree: r.agree === null ? null : Boolean(r.agree),
      }));
    },
  };
}

/** In tests, keep telemetry in memory so CI never mutates tracked data files. */
let testRows: AdapterMetricRow[] = [];
const inMemorySink: AdapterMetricSink = {
  async record(row) {
    testRows.push(row);
    if (testRows.length > 10_000) testRows = testRows.slice(-10_000);
  },
  async read(limit) {
    return testRows.slice(-limit).reverse();
  },
};

function createLocalSink(): AdapterMetricSink {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return inMemorySink;
  const file = seoStudioDataFile(METRICS_FILE);
  return {
    async record(row) {
      await mkdir(path.dirname(file), { recursive: true });
      await appendFile(file, `${JSON.stringify(row)}\n`, "utf8");
    },
    async read(limit) {
      let raw = "";
      try {
        raw = await readFile(file, "utf8");
      } catch {
        return [];
      }
      const rows: AdapterMetricRow[] = [];
      for (const line of raw.split("\n")) {
        if (!line.trim()) continue;
        try {
          rows.push(JSON.parse(line) as AdapterMetricRow);
        } catch {
          // Ignore a truncated tail; never fail the panel over it.
        }
      }
      return rows.slice(-Math.min(limit, MAX_LOCAL_ROWS)).reverse();
    },
  };
}

function sink(): AdapterMetricSink {
  if (overrideSink) return overrideSink;
  return isSupabaseConfigured() ? createSupabaseSink() : createLocalSink();
}

/** Fire-and-forget: telemetry must never change a generation's outcome. */
export function recordAdapterMetric(input: AdapterMetricInput): void {
  const row = toRow(input);
  void sink().record(row).catch(() => {});
}

export async function readAdapterMetrics(limit = 2000): Promise<AdapterMetricRow[]> {
  return sink().read(limit);
}
