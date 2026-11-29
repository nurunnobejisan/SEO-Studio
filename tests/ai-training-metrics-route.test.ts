import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as metricsGet } from "../src/app/api/ai-training/metrics/route";
import {
  recordAdapterMetric,
  setAdapterMetricSink,
  type AdapterMetricRow,
  type AdapterMetricSink,
} from "../src/lib/ai/metrics-store";

type RouteRequest = Parameters<typeof metricsGet>[0];
const OPERATOR_HEADERS = { authorization: "Bearer test-token" };

function memorySink(rows: AdapterMetricRow[] = []): AdapterMetricSink {
  return {
    async record(row) {
      rows.push(row);
    },
    async read(limit) {
      return rows.slice(-limit);
    },
  };
}

beforeEach(() => {
  process.env.SEO_STUDIO_API_BEARER_TOKEN = "test-token";
  setAdapterMetricSink(memorySink());
});

afterEach(() => {
  delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
  setAdapterMetricSink(null);
});

describe("operator metrics route", () => {
  it("401s without operator auth", async () => {
    const request = new Request("http://localhost/api/ai-training/metrics") as unknown as RouteRequest;
    const res = await metricsGet(request);
    expect(res.status).toBe(401);
  });

  it("returns aggregates from whitelisted metadata only", async () => {
    const rows: AdapterMetricRow[] = [];
    setAdapterMetricSink(memorySink(rows));
    recordAdapterMetric({
      kind: "gate",
      task: "schema_generation",
      provider: "seo-studio-tuned:run-1",
      mode: "on",
      failures: ["bad_type"],
    });

    const request = new Request("http://localhost/api/ai-training/metrics", {
      headers: OPERATOR_HEADERS,
    }) as unknown as RouteRequest;
    const res = await metricsGet(request);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { rowsRead: number; summary: { tasks: Array<{ failureRate: number }> } };
    expect(body.rowsRead).toBe(1);
    expect(body.summary.tasks[0]?.failureRate).toBe(1);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      "agree",
      "at",
      "failures",
      "kind",
      "latencyMs",
      "mode",
      "provider",
      "task",
    ]);
  });
});
