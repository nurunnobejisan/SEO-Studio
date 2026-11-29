/**
 * WS1 PR 1a — tenant isolation for the operator-loop Supabase adapters.
 *
 * ADR-v4-00 acceptance criterion 1: tenant A cannot read or approve tenant
 * B's schedule/proposal/approval/snapshot/event rows through the repository
 * (assert 404/empty, never 403-with-data). Runs against the in-memory fake so
 * isolation here is purely the adapters' (tenant_id, property_id) scoping;
 * the RLS layer of the same guarantee is asserted in
 * tests/operator-migration.test.ts.
 */

import { describe, expect, it } from "vitest";
import type { FixPatch, PatchTriage } from "../healing/index.ts";
import {
  assertOperatorScope,
  createSupabaseApprovalQueue,
  createSupabaseHealingEventBus,
  createSupabaseRollbackStore,
  createSupabaseScanScheduler,
} from "../healing/supabase-adapters.ts";
import { FakeOperatorSupabase } from "./helpers/operator-fake-supabase.ts";

const NOW = "2026-03-01T12:00:00.000Z";
const TARGET_URL = "https://example.com/blog/widgets";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";

const TRIAGE: PatchTriage = {
  mutations: [{ field: "meta_description", risk: "low", action: "replace" }],
  overallRisk: "low",
  autoDeployable: true,
  requiresApproval: false,
  issues: [],
};

function makePatch(patchId: string): FixPatch {
  return {
    patchId,
    auditId: "aud_iso_1",
    targetUrl: TARGET_URL,
    mode: "universal",
    createdAt: NOW,
    mutations: [
      {
        field: "meta_description",
        action: "replace",
        before: "old",
        after: "new",
        risk: "low",
        autoApply: true,
      },
    ],
  };
}

/** Two tenants, one shared store, one property each. */
function setup() {
  const db = new FakeOperatorSupabase();
  const propertyA = db.seed("properties", { client_id: TENANT_A }).id as string;
  const propertyB = db.seed("properties", { client_id: TENANT_B }).id as string;
  return { db, propertyA, propertyB };
}

describe("operator scope guard", () => {
  it("accepts a property that belongs to the tenant", async () => {
    const { db, propertyA } = setup();
    await expect(
      assertOperatorScope({ client: db, tenantId: TENANT_A, propertyId: propertyA }),
    ).resolves.toBeUndefined();
  });

  it("rejects a property that belongs to another tenant", async () => {
    const { db, propertyB } = setup();
    await expect(
      assertOperatorScope({ client: db, tenantId: TENANT_A, propertyId: propertyB }),
    ).rejects.toThrow(/does not belong to tenant/);
  });

  it("rejects an empty scope", async () => {
    await expect(
      assertOperatorScope({ client: new FakeOperatorSupabase(), tenantId: "", propertyId: "p" }),
    ).rejects.toThrow(/requires both/);
  });
});

describe("approval queue isolation", () => {
  it("hides tenant A's proposal from tenant B (empty, not 403-with-data)", async () => {
    const { db, propertyA, propertyB } = setup();
    const queueA = await createSupabaseApprovalQueue({ client: db, tenantId: TENANT_A, propertyId: propertyA });
    const queueB = await createSupabaseApprovalQueue({ client: db, tenantId: TENANT_B, propertyId: propertyB });

    const request = await queueA.submit({ patch: makePatch("patch_A1"), triage: TRIAGE, now: NOW });

    expect(await queueB.get(request.id)).toBeNull();
    expect(await queueB.list()).toEqual([]);
    expect(await queueB.pending()).toEqual([]);
    expect(await queueB.decide(request.id, "approved")).toBeNull();
    // Tenant A still sees it.
    expect((await queueA.get(request.id))?.patchId).toBe("patch_A1");
    expect(await queueA.pending()).toHaveLength(1);
  });

  it("keeps decisions isolated: A approving its proposal never touches B's ledger", async () => {
    const { db, propertyA, propertyB } = setup();
    const queueA = await createSupabaseApprovalQueue({ client: db, tenantId: TENANT_A, propertyId: propertyA });
    const queueB = await createSupabaseApprovalQueue({ client: db, tenantId: TENANT_B, propertyId: propertyB });

    const requestA = await queueA.submit({ patch: makePatch("patch_A2"), triage: TRIAGE, now: NOW });
    const requestB = await queueB.submit({ patch: makePatch("patch_B1"), triage: TRIAGE, now: NOW });

    const decided = await queueA.decide(requestA.id, "approved", "ship it", NOW);
    expect(decided?.status).toBe("approved");
    expect(decided?.note).toBe("ship it");

    // B's proposal and the approval ledger are untouched / invisible to A.
    expect((await queueB.get(requestB.id))?.status).toBe("pending");
    const ledger = db.tables.get("approvals") ?? [];
    const ledgerByTenant = ledger.reduce((counts, row) => {
      const tenant = row.tenant_id as string;
      counts.set(tenant, (counts.get(tenant) ?? 0) + 1);
      return counts;
    }, new Map<string, number>());
    expect(ledgerByTenant.get(TENANT_A)).toBe(1);
    expect(ledgerByTenant.get(TENANT_B)).toBeUndefined();
  });

  it("records auto-approvals with the policy snapshot (ADR §2.3)", async () => {
    const { db, propertyA } = setup();
    const queueA = await createSupabaseApprovalQueue({ client: db, tenantId: TENANT_A, propertyId: propertyA });

    const request = await queueA.submit({
      patch: makePatch("patch_A3"),
      triage: TRIAGE,
      policy: { enabled: true, maxRisk: "low" },
      now: NOW,
    });

    expect(request.status).toBe("auto_approved");
    const ledger = (db.tables.get("approvals") ?? []).filter((row) => row.tenant_id === TENANT_A);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.decision).toBe("auto_approved");
    expect(ledger[0]?.policy_snapshot).toEqual({ enabled: true, maxRisk: "low" });
  });
});

describe("rollback store isolation", () => {
  it("versions snapshots per tenant for the same target URL", async () => {
    const { db, propertyA, propertyB } = setup();
    const storeA = await createSupabaseRollbackStore({ client: db, tenantId: TENANT_A, propertyId: propertyA });
    const storeB = await createSupabaseRollbackStore({ client: db, tenantId: TENANT_B, propertyId: propertyB });

    const snapA = await storeA.record({ patchId: "pA", targetUrl: TARGET_URL, platform: "wordpress", snapshot: { title: "A" }, now: NOW });
    const snapB = await storeB.record({ patchId: "pB", targetUrl: TARGET_URL, platform: "wordpress", snapshot: { title: "B" }, now: NOW });

    // Independent version counters for the identical target URL.
    expect(snapA.version).toBe(1);
    expect(snapB.version).toBe(1);

    expect(await storeB.get(snapA.id)).toBeNull();
    expect((await storeA.get(snapA.id))?.patchId).toBe("pA");
    expect(await storeA.history(TARGET_URL)).toHaveLength(1);
    expect(await storeA.size()).toBe(1);
    expect(await storeB.size()).toBe(1);
  });
});

describe("scan scheduler isolation", () => {
  it("scopes schedules and due jobs to their own tenant", async () => {
    const { db, propertyA, propertyB } = setup();
    const schedulerA = await createSupabaseScanScheduler({ client: db, tenantId: TENANT_A, propertyId: propertyA });
    const schedulerB = await createSupabaseScanScheduler({ client: db, tenantId: TENANT_B, propertyId: propertyB });

    await schedulerA.register({ targetUrl: TARGET_URL, cron: "* * * * *", id: "sch_A" });

    expect(await schedulerB.list()).toEqual([]);

    const now = new Date(NOW);
    const jobsA = await schedulerA.takeDue(now);
    expect(jobsA).toHaveLength(1);
    expect(await schedulerB.takeDue(now)).toEqual([]);

    // Idempotent per due minute: a second tick in the same minute adds nothing.
    expect(await schedulerA.takeDue(now)).toHaveLength(1);

    // Manual/webhook jobs are tenant-scoped too.
    const manualJob = await schedulerA.manual(TARGET_URL, now);
    expect(manualJob.trigger).toBe("manual");
    expect(await schedulerB.queued()).toEqual([]);

    // drain() is a read in the durable adapter — jobs stay queued for the tick.
    await schedulerA.drain();
    expect(await schedulerA.queued()).toHaveLength(2);
  });
});

describe("event bus isolation", () => {
  it("never delivers tenant A's events to tenant B", async () => {
    const { db, propertyA, propertyB } = setup();
    const busA = await createSupabaseHealingEventBus({ client: db, tenantId: TENANT_A, propertyId: propertyA });
    const busB = await createSupabaseHealingEventBus({ client: db, tenantId: TENANT_B, propertyId: propertyB });

    const seenByB: string[] = [];
    busB.subscribe((event) => seenByB.push(event.id));

    const event = await busA.emit({ type: "alert", message: "verification failed", patchId: "pA", at: NOW });

    expect(await busB.all()).toEqual([]);
    expect(await busB.alerts()).toEqual([]);
    expect(seenByB).toEqual([]);
    expect(await busA.all()).toHaveLength(1);
    expect((await busA.alerts())[0]?.id).toBe(event.id);
  });
});
