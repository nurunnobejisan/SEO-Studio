/** Durable deployment ledger: one scoped row per run, failed verify = failed. */

import { describe, expect, it } from "vitest";
import { createSupabaseDeploymentRecorder } from "../healing/supabase-adapters.ts";
import type { HealingRunResult } from "../healing/types.ts";
import { FakeOperatorSupabase } from "./helpers/operator-fake-supabase.ts";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const PROPERTY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function seeded(): FakeOperatorSupabase {
  const client = new FakeOperatorSupabase();
  client.seed("properties", { id: PROPERTY_A, client_id: TENANT_A });
  client.seed("properties", { id: PROPERTY_B, client_id: TENANT_B });
  return client;
}

function result(
  overrides: Partial<HealingRunResult> & { status: HealingRunResult["status"] },
): HealingRunResult {
  return {
    runId: "run-1",
    targetUrl: "https://a.example/hotel",
    patchId: "patch-1",
    approval: { id: "apr-1" },
    deployment: {
      patchId: "patch-1",
      targetUrl: "https://a.example/hotel",
      platform: "custom",
      status: "deployed",
      applied: 2,
      queued: 0,
      rolledBack: false,
      errors: [],
      diff: [],
      timestamp: "2026-11-29T10:01:00.000Z",
    },
    verification: null,
    snapshotId: "snap-1",
    events: [],
    startedAt: "2026-11-29T10:00:00.000Z",
    finishedAt: "2026-11-29T10:01:00.000Z",
    ...overrides,
  } as HealingRunResult;
}

describe("WS1 — durable deployment ledger", () => {
  it("records a deployed run and deduplicates the same run id", async () => {
    const client = seeded();
    const recorder = await createSupabaseDeploymentRecorder({
      client,
      tenantId: TENANT_A,
      propertyId: PROPERTY_A,
    });

    const first = await recorder.record(result({ status: "deployed" }));
    expect(first).toMatchObject({ status: "deployed", deduplicated: false });
    const again = await recorder.record(result({ status: "deployed" }));
    expect(again).toMatchObject({ status: "deployed", deduplicated: true });
    expect(client.tables.get("deployments")).toHaveLength(1);
    expect(client.tables.get("deployments")?.[0]).toMatchObject({
      tenant_id: TENANT_A,
      property_id: PROPERTY_A,
      applied: 2,
      errors: [],
    });
  });

  it("marks a failed verification as failed, not deployed", async () => {
    const client = seeded();
    const recorder = await createSupabaseDeploymentRecorder({
      client,
      tenantId: TENANT_B,
      propertyId: PROPERTY_B,
    });
    const stored = await recorder.record(
      result({
        status: "rolled_back",
        deployment: {
          patchId: "patch-1",
          targetUrl: "https://a.example/hotel",
          platform: "custom",
          status: "rolled_back",
          applied: 1,
          queued: 0,
          rolledBack: true,
          errors: [],
          diff: [],
          timestamp: "2026-11-29T10:01:00.000Z",
        },
        verification: {
          url: "https://a.example/hotel",
          status: 200,
          httpOk: false,
          domMatches: false,
          jsonLdValid: true,
          checks: [],
          jsonLd: null,
          errors: ["stale content after deploy"],
          verifiedAt: "2026-11-29T10:01:00.000Z",
        },
      }),
    );
    expect(stored).toMatchObject({ status: "failed", deduplicated: false });
    expect(client.tables.get("deployments")?.[0]).toMatchObject({
      status: "failed",
      errors: ["stale content after deploy"],
    });
  });

  it("does not write a row when there was no deployment attempt", async () => {
    const client = seeded();
    const recorder = await createSupabaseDeploymentRecorder({
      client,
      tenantId: TENANT_A,
      propertyId: PROPERTY_A,
    });
    expect(
      await recorder.record(
        result({ status: "queued", deployment: null, verification: null }),
      ),
    ).toBeNull();
    expect(client.tables.get("deployments")).toBeUndefined();
  });
});
