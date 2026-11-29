/**
 * WS1 PR 1b — signed tick, atomic lease, resumable stages and cron config.
 *
 * The store double models the two DB guarantees the tick relies on; the route
 * tests prove a caller cannot smuggle tenant/property ids into a tick.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  bearerToken,
  createSupabaseTickStore,
  cronTokenMatches,
  runOperatorTick,
  type TickSupabaseClient,
} from "../healing/operator-tick.ts";
import type { HealingRunResult } from "../healing/types.ts";
import { GET as tickGet, POST as tickPost } from "../src/app/api/operator/tick/route.ts";
import { setOperatorRuntimeForTests } from "../src/lib/operator/runtime.ts";
import { createMemoryTickStore, seedSchedule } from "./helpers/operator-tick-store.ts";

const TENANT = "11111111-1111-4111-8111-111111111111";
const PROPERTY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BASE = "https://hotel.example/";
const NOW = new Date("2026-11-29T07:15:00.000Z");
const ENV_SNAPSHOT = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) delete process.env[key];
  }
  Object.assign(process.env, ENV_SNAPSHOT);
}

function result(status: HealingRunResult["status"] = "deployed", runId = "run"): HealingRunResult {
  return {
    runId,
    targetUrl: BASE,
    patchId: "ptch_1",
    status,
    approval: {
      id: "apr_1",
      patchId: "ptch_1",
      targetUrl: BASE,
      triage: {
        mutations: [],
        overallRisk: "low",
        autoDeployable: true,
        requiresApproval: false,
        issues: [],
      },
      diff: [],
      status: status === "rejected" ? "rejected" : "auto_approved",
      reason: "test",
      createdAt: NOW.toISOString(),
    },
    deployment: null,
    verification: null,
    snapshotId: null,
    events: [],
    startedAt: NOW.toISOString(),
    finishedAt: NOW.toISOString(),
  };
}

afterEach(() => {
  restoreEnv();
  setOperatorRuntimeForTests(null);
  vi.restoreAllMocks();
});

describe("WS1 PR 1b — signed cron auth", () => {
  it("accepts only a timing-safe bearer token and fails closed without a secret", () => {
    expect(bearerToken("Bearer s3cret")).toBe("s3cret");
    expect(bearerToken("bearer  s3cret ")).toBe("s3cret");
    expect(bearerToken("Basic s3cret")).toBeNull();
    expect(bearerToken(null)).toBeNull();

    expect(cronTokenMatches("s3cret", "s3cret")).toBe(true);
    expect(cronTokenMatches("wrong", "s3cret")).toBe(false);
    expect(cronTokenMatches(null, "s3cret")).toBe(false);
    expect(cronTokenMatches("s3cret", "")).toBe(false);
  });

  it("returns 503 without CRON_SECRET and 401 for a bad token on both methods", async () => {
    delete process.env.CRON_SECRET;
    const noSecret = new NextRequest("http://localhost/api/operator/tick", { method: "POST" });
    expect((await tickPost(noSecret)).status).toBe(503);

    process.env.CRON_SECRET = "s3cret";
    const bad = new NextRequest("http://localhost/api/operator/tick", {
      method: "GET",
      headers: { authorization: "Bearer wrong" },
    });
    expect((await tickGet(bad)).status).toBe(401);
  });

  it("rejects malformed bodies", async () => {
    process.env.CRON_SECRET = "s3cret";
    const bad = new NextRequest("http://localhost/api/operator/tick", {
      method: "POST",
      headers: { authorization: "Bearer s3cret", "content-type": "application/json" },
      body: "{not json",
    });
    expect((await tickPost(bad)).status).toBe(400);
  });

  it("ignores tenant/property fields supplied in the request body", async () => {
    process.env.CRON_SECRET = "s3cret";
    const store = createMemoryTickStore({ [PROPERTY]: TENANT });
    seedSchedule(store, 0);
    setOperatorRuntimeForTests({
      store,
      processJob: async (_job, ctx) => result("deployed", ctx.runId),
    });
    const req = new NextRequest("http://localhost/api/operator/tick", {
      method: "POST",
      headers: { authorization: "Bearer s3cret", "content-type": "application/json" },
      body: JSON.stringify({
        batchId: "body-batch",
        tenantId: "22222222-2222-4222-8222-222222222222",
        propertyId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      }),
    });
    const res = await tickPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.batchId).toBe("body-batch");
    // The hostile ids in the body never reach the store: every run is scoped
    // to the tenant/property from the schedule row.
    expect(store.runs).toHaveLength(1);
    expect(store.runs[0]!.tenant_id).toBe(TENANT);
    expect(store.runs[0]!.property_id).toBe(PROPERTY);
  });
});

describe("WS1 PR 1b — lease, idempotency and resumable stages", () => {
  it("overlapping ticks with the same batch_id create exactly one run", async () => {
    const store = createMemoryTickStore({ [PROPERTY]: TENANT });
    seedSchedule(store, 0);
    let calls = 0;
    const deps = {
      store,
      now: () => NOW,
      processJob: async (_job: unknown, ctx: { runId: string }) => {
        calls += 1;
        return result("deployed", ctx.runId);
      },
    };
    const [a, b] = await Promise.all([
      runOperatorTick(deps, { batchId: "batch-1" }),
      runOperatorTick(deps, { batchId: "batch-1" }),
    ]);
    expect([a.claimed, b.claimed].sort()).toEqual([0, 1]);
    expect(store.runs).toHaveLength(1);
    expect(calls).toBe(1);
  });

  it("processes 10 due schedules within the 60s route budget", async () => {
    const store = createMemoryTickStore({ [PROPERTY]: TENANT });
    for (let i = 0; i < 10; i += 1) seedSchedule(store, i);
    let monotonic = 0;
    const deps = {
      store,
      now: () => NOW,
      monotonicNow: () => monotonic,
      processJob: async (_job: unknown, ctx: { runId: string }) => {
        monotonic += 1; // deterministic stand-in for real work
        return result("deployed", ctx.runId);
      },
    };
    const summary = await runOperatorTick(deps, { batchId: "batch-10", limit: 10 });
    expect(summary.due).toBe(10);
    expect(summary.claimed).toBe(10);
    expect(summary.completed).toBe(10);
    expect(summary.failed).toBe(0);
    expect(new Set(summary.runs.map((r) => r.runId)).size).toBe(10);
    expect(summary.durationMs).toBeLessThan(60_000);

    expect(store.runs).toHaveLength(10);
    for (const run of store.runs) {
      expect(run.status).toBe("completed");
      expect(run.stage).toBe("done");
      expect(run.cursor.batchId).toMatch(/^batch-10:/);
      expect(run.cursor.resultStatus).toBe("deployed");
    }
    for (const schedule of store.schedules) {
      expect(schedule.last_run_at).toBe(NOW.toISOString());
      expect(schedule.lease_owner).toBeNull(); // schedule lease released
      expect(schedule.lease_until).toBeNull();
    }
  });

  it("stops claiming new work once the time budget is exhausted", async () => {
    const store = createMemoryTickStore({ [PROPERTY]: TENANT });
    for (let i = 0; i < 12; i += 1) seedSchedule(store, i);
    let monotonic = 0;
    const deps = {
      store,
      now: () => NOW,
      monotonicNow: () => (monotonic += 1),
      processJob: async (_job: unknown, ctx: { runId: string }) => result("deployed", ctx.runId),
    };
    const summary = await runOperatorTick(deps, { batchId: "batch-budget", limit: 12, timeBudgetMs: 2 });
    expect(summary.due).toBe(12);
    expect(summary.claimed).toBe(1);
    expect(summary.budgetExceeded).toBe(true);
    expect(store.runs).toHaveLength(1);
  });

  it("marks a failed run without advancing lastRunAt, and passes autopilot off by default", async () => {
    const store = createMemoryTickStore({ [PROPERTY]: TENANT });
    seedSchedule(store, 0);
    let sawPolicy: boolean | undefined;
    const deps = {
      store,
      now: () => NOW,
      processJob: async (
        _job: unknown,
        ctx: { schedule: { autopilot_policy: { enabled: boolean } } },
      ) => {
        sawPolicy = ctx.schedule.autopilot_policy.enabled;
        throw new Error("pipeline exploded");
      },
    };
    const summary = await runOperatorTick(deps, { batchId: "batch-fail" });
    expect(summary.failed).toBe(1);
    expect(sawPolicy).toBe(false);
    expect(store.runs).toHaveLength(1);
    const run = store.runs[0]!;
    expect(run.status).toBe("failed");
    expect(run.stage).toBe("error");
    expect(run.error).toBe("pipeline exploded");
    expect(store.schedules[0]!.last_run_at).toBeNull();
    expect(store.schedules[0]!.lease_owner).toBeNull();
  });

  it("skips schedules whose cron does not match or that already ran this minute", async () => {
    const store = createMemoryTickStore({ [PROPERTY]: TENANT });
    seedSchedule(store, 0, { cron: "0 3 * * *" }); // 03:00, not 07:15
    seedSchedule(store, 1, { last_run_at: NOW.toISOString() });
    let calls = 0;
    const summary = await runOperatorTick(
      {
        store,
        now: () => NOW,
        processJob: async () => {
          calls += 1;
          return result("deployed");
        },
      },
      { batchId: "batch-skip" },
    );
    expect(summary.skipped).toBe(2);
    expect(summary.claimed).toBe(0);
    expect(calls).toBe(0);
  });
});

describe("WS1 PR 1b — Supabase tick store scoping", () => {
  it("passes both ids to the lease RPC and every row update", async () => {
    const calls: Array<{ method: string; table?: string; eq: Array<[string, unknown]>; values?: unknown }> = [];
    function query(table: string) {
      const builder: Record<string, unknown> = {};
      const eq: Array<[string, unknown]> = [];
      for (const method of ["select", "order", "limit", "insert"]) builder[method] = () => builder;
      builder.eq = (column: string, value: unknown) => {
        eq.push([column, value]);
        return builder;
      };
      builder.update = (values: unknown) => {
        calls.push({ method: "update", table, eq, values });
        return builder;
      };
      builder.then = (resolve: (v: unknown) => unknown) =>
        resolve({ data: table === "operator_schedules" ? [] : null, error: null });
      return builder;
    }
    const client = {
      from: (table: string) => query(table),
      rpc: async (name: string, params: Record<string, unknown>) => {
        calls.push({ method: `rpc:${name}`, eq: [], values: params });
        return { data: "run-1", error: null };
      },
    } as unknown as TickSupabaseClient;
    const store = createSupabaseTickStore(client);
    const scope = { tenantId: TENANT, propertyId: PROPERTY, targetUrl: BASE };

    expect(await store.dueSchedules(NOW, 10)).toEqual([]);
    expect(await store.acquireLease({
      scope,
      scheduleId: "schedule-1",
      batchId: "batch-1",
      owner: "owner-1",
      until: NOW.toISOString(),
    })).toBe("run-1");
    await store.updateRun(scope, "run-1", { stage: "done" });
    await store.updateSchedule(scope, "schedule-1", { last_run_at: NOW.toISOString() });

    const rpcCall = calls.find((c) => c.method === "rpc:operator_acquire_lease");
    expect(rpcCall?.values).toMatchObject({ p_tenant: TENANT, p_property: PROPERTY });
    for (const call of calls.filter((c) => c.method === "update")) {
      expect(call.eq).toContainEqual(["tenant_id", TENANT]);
      expect(call.eq).toContainEqual(["property_id", PROPERTY]);
    }
  });
});
