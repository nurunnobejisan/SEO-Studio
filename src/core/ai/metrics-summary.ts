/** Pure aggregator for durable adapter metrics (v2 WP6 follow-up, D-045). */

import type { AdapterMetricRow } from "@/lib/ai/metrics-store";

export interface AdapterTaskMetric {
  task: string;
  provider: string;
  gateCalls: number;
  gateFailures: number;
  failureRate: number;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
}

export interface AdapterMetricsSummary {
  tasks: AdapterTaskMetric[];
  shadowAgreementRate: number | null;
  shadowSamples: number;
}

function percentile(values: number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)] ?? null;
}

export function summarizeAdapterMetrics(rows: readonly AdapterMetricRow[]): AdapterMetricsSummary {
  const groups = new Map<string, AdapterMetricRow[]>();
  for (const row of rows) {
    const key = `${row.task}|${row.provider}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const tasks: AdapterTaskMetric[] = [];
  for (const [key, group] of groups) {
    const [task, provider] = key.split("|");
    const gateRows = group.filter((r) => r.kind === "gate");
    const latencies = group
      .filter((r) => r.kind === "latency" && r.latencyMs !== null)
      .map((r) => r.latencyMs as number);
    const failures = gateRows.filter((r) => r.failures.length > 0).length;
    tasks.push({
      task: task ?? "unknown",
      provider: provider ?? "unknown",
      gateCalls: gateRows.length,
      gateFailures: failures,
      failureRate: gateRows.length ? failures / gateRows.length : 0,
      p50LatencyMs: percentile(latencies, 0.5),
      p95LatencyMs: percentile(latencies, 0.95),
    });
  }
  tasks.sort((a, b) => a.task.localeCompare(b.task) || a.provider.localeCompare(b.provider));

  const shadowRows = rows.filter((r) => r.kind === "shadow" && r.agree !== null);
  const agreed = shadowRows.filter((r) => r.agree === true).length;

  return {
    tasks,
    shadowAgreementRate: shadowRows.length ? agreed / shadowRows.length : null,
    shadowSamples: shadowRows.length,
  };
}
