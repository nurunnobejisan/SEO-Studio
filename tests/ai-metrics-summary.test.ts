import { describe, expect, it } from "vitest";
import { summarizeAdapterMetrics } from "../src/core/ai/metrics-summary";
import type { AdapterMetricRow } from "../src/lib/ai/metrics-store";

function row(overrides: Partial<AdapterMetricRow>): AdapterMetricRow {
  return {
    at: "2026-11-29T00:00:00.000Z",
    kind: "gate",
    task: "schema_generation",
    provider: "seo-studio-tuned:run-1",
    mode: "on",
    failures: [],
    latencyMs: null,
    agree: null,
    ...overrides,
  };
}

describe("adapter metrics summary", () => {
  it("computes failure rate and p50/p95 per task and provider", () => {
    const rows = [
      row({ failures: [] }),
      row({ failures: ["bad_type"] }),
      row({ kind: "latency", latencyMs: 100 }),
      row({ kind: "latency", latencyMs: 200 }),
      row({ kind: "latency", latencyMs: 900 }),
      row({ task: "rag_synthesis", failures: [] }),
    ];
    const result = summarizeAdapterMetrics(rows);
    const schema = result.tasks.find((t) => t.task === "schema_generation");
    expect(schema?.gateCalls).toBe(2);
    expect(schema?.failureRate).toBe(0.5);
    expect(schema?.p50LatencyMs).toBe(200);
    expect(schema?.p95LatencyMs).toBe(900);
    expect(result.tasks.find((t) => t.task === "rag_synthesis")?.failureRate).toBe(0);
  });

  it("reports shadow agreement only from explicit samples", () => {
    const rows = [
      row({ kind: "shadow", agree: true, task: "metadata_generation" }),
      row({ kind: "shadow", agree: false, task: "metadata_generation" }),
      row({ kind: "shadow", agree: null, task: "metadata_generation" }),
    ];
    const result = summarizeAdapterMetrics(rows);
    expect(result.shadowSamples).toBe(2);
    expect(result.shadowAgreementRate).toBe(0.5);
  });

  it("never synthesizes a rate from empty telemetry", () => {
    const result = summarizeAdapterMetrics([]);
    expect(result.tasks).toEqual([]);
    expect(result.shadowAgreementRate).toBeNull();
  });
});
