import { describe, expect, it } from "vitest";
import type { FixPatch } from "../ai/types.ts";
import type { Principal } from "../platform/types.ts";
import { createSupabaseOperatorStores } from "../src/lib/operator/adapters.ts";
import { scopeFromPrincipal } from "../src/lib/operator/scope.ts";
import type { TenantScope } from "../src/lib/operator/types.ts";
import { createMemoryOperatorStore } from "./helpers/operator-store.ts";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const PROPERTY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const URL_A = "https://hotel-a.example/";
const URL_B = "https://hotel-b.example/";

const scopeA: TenantScope = { tenantId: TENANT_A, propertyId: PROPERTY_A, targetUrl: URL_A };
const scopeB: TenantScope = { tenantId: TENANT_B, propertyId: PROPERTY_B, targetUrl: URL_B };

function principal(id: string, organizationId?: string): Principal {
  return {
    id,
    role: "admin",
    ...(organizationId ? { organizationId } : {}),
  };
}

function newStore() {
  return createMemoryOperatorStore({
    properties: { [PROPERTY_A]: TENANT_A, [PROPERTY_B]: TENANT_B },
  });
}

const patch: FixPatch = {
  patchId: "ptch_1",
  auditId: "aud_1",
  targetUrl: URL_A,
  mode: "universal",
  createdAt: "2026-11-29T00:00:00.000Z",
  mutations: [],
};

describe("WS1 PR 1a — tenant scope", () => {
  it("builds a scope from a verified principal and rejects invalid identities", () => {
    expect(scopeFromPrincipal(principal("op_1", TENANT_A), PROPERTY_A, URL_A)).toEqual(scopeA);
    expect(() => scopeFromPrincipal(principal("", TENANT_A), PROPERTY_A, URL_A)).toThrow(
      /authenticated principal/,
    );
    expect(() => scopeFromPrincipal(principal("op_1"), PROPERTY_A, URL_A)).toThrow(/organizationId/);
    expect(() => scopeFromPrincipal(principal("op_1", "org_demo"), PROPERTY_A, URL_A)).toThrow(/UUID/);
    expect(() => scopeFromPrincipal(principal("op_1", TENANT_A), "not-a-uuid", URL_A)).toThrow(/UUID/);
  });
});

describe("WS1 PR 1a — two-tenant repository isolation", () => {
  it("returns empty/null for another tenant instead of leaking rows", async () => {
    const store = newStore();
    await store.issues.insert(scopeA, {
      runId: null,
      issueKey: "missing_title",
      category: "metadata",
      risk: "low",
      status: "open",
      evidence: {},
      firstSeenAt: "2026-11-29T00:00:00.000Z",
      resolvedAt: null,
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    });
    await store.issues.insert(scopeB, {
      runId: null,
      issueKey: "missing_title",
      category: "metadata",
      risk: "low",
      status: "open",
      evidence: {},
      firstSeenAt: "2026-11-29T00:00:00.000Z",
      resolvedAt: null,
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    });

    const aIssues = await store.issues.list(scopeA);
    const bIssues = await store.issues.list(scopeB);
    expect(aIssues).toHaveLength(1);
    expect(bIssues).toHaveLength(1);
    expect(aIssues[0]!.tenantId).toBe(TENANT_A);
    expect(bIssues[0]!.tenantId).toBe(TENANT_B);

    expect(await store.issues.get(scopeA, bIssues[0]!.id)).toBeNull();
    expect(await store.issues.get(scopeB, aIssues[0]!.id)).toBeNull();
    expect(
      await store.issues.update(scopeA, bIssues[0]!.id, { status: "dismissed" }),
    ).toBeNull();
    expect((await store.issues.get(scopeB, bIssues[0]!.id))?.status).toBe("open");
  });

  it("rejects a property that does not belong to the tenant", async () => {
    const store = newStore();
    const wrongScope: TenantScope = { ...scopeA, propertyId: PROPERTY_B };
    await expect(
      store.proposals.insert(wrongScope, {
        runId: null,
        issueId: null,
        patchId: "ptch_wrong",
        diff: [],
        risk: "low",
        rationale: "",
        evidenceUrls: [],
        status: "draft",
        humanEdited: false,
        createdAt: "2026-11-29T00:00:00.000Z",
        updatedAt: "2026-11-29T00:00:00.000Z",
      }),
    ).rejects.toThrow(/does not belong/);
  });

  it("exposes no update or delete path on the append-only event store", () => {
    const store = newStore();
    expect(Object.keys(store.events).sort()).toEqual(["append", "get", "list"]);
  });

  it("acquires a lease idempotently per batch and idempotency key", async () => {
    const store = newStore();
    await store.schedules.insert(scopeA, {
      targetUrl: URL_A,
      cron: "0 * * * *",
      preset: "hourly",
      enabled: true,
      autopilotPolicy: { enabled: false, maxRisk: "low" },
      lastRunAt: null,
      leaseOwner: null,
      leaseUntil: null,
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    });
    const schedule = (await store.schedules.list(scopeA))[0]!;
    const input = {
      scope: scopeA,
      scheduleId: schedule.id,
      owner: "tick_1",
      until: "2026-11-29T00:01:00.000Z",
      batchId: "batch_1",
      idempotencyKey: "key_1",
    };
    const first = await store.acquireLease(input);
    expect(first).toBeTruthy();
    expect(await store.acquireLease(input)).toBeNull();
    expect(await store.acquireLease({ ...input, batchId: "batch_2" })).toBeTruthy();
    expect(await store.runs.list(scopeA)).toHaveLength(2);
  });
});

describe("WS1 PR 1a — Supabase adapters behind existing interfaces", () => {
  it("defaults approvals to pending and persists the policy snapshot only after flush", async () => {
    const store = newStore();
    const adapter = createSupabaseOperatorStores(store, scopeA);
    const request = adapter.approvals.submit({
      patch,
      triage: {
        mutations: [{ field: "title", risk: "low", action: "replace" }],
        overallRisk: "low",
        autoDeployable: true,
        requiresApproval: false,
        issues: [],
      },
    });
    expect(request.status).toBe("pending");
    expect(await store.approvals.list(scopeA)).toHaveLength(0);
    await adapter.flush();
    const approvals = await store.approvals.list(scopeA);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.decision).toBe("pending");
    expect(approvals[0]!.policySnapshot).toEqual({ enabled: false, maxRisk: "low" });
  });

  it("auto-approves only when the per-property policy is explicitly enabled at low risk", async () => {
    const adapter = createSupabaseOperatorStores(newStore(), scopeA);
    const request = adapter.approvals.submit({
      patch,
      triage: {
        mutations: [{ field: "title", risk: "low", action: "replace" }],
        overallRisk: "low",
        autoDeployable: true,
        requiresApproval: false,
        issues: [],
      },
      policy: { enabled: true, maxRisk: "low" },
    });
    expect(request.status).toBe("auto_approved");
  });

  it("keeps rollback versions monotonic and scopes events to the property", async () => {
    const store = newStore();
    const adapter = createSupabaseOperatorStores(store, scopeA);
    const first = adapter.rollbackStore.record({
      patchId: "ptch_1",
      targetUrl: URL_A,
      platform: "wordpress",
      snapshot: { title: "Before" },
    });
    const second = adapter.rollbackStore.record({
      patchId: "ptch_2",
      targetUrl: URL_A,
      platform: "wordpress",
      snapshot: { title: "After" },
    });
    expect(first.version).toBe(1);
    expect(second.version).toBe(2);
    expect(adapter.rollbackStore.latest(URL_A)?.id).toBe(second.id);

    adapter.events.emit({ type: "scan_started", message: "scan" });
    await adapter.flush();
    expect(await store.events.list(scopeA)).toHaveLength(1);
    expect(await store.events.list(scopeB)).toHaveLength(0);
  });

  it("hydrates pending approvals without mixing tenants", async () => {
    const store = newStore();
    const seed = createSupabaseOperatorStores(store, scopeA);
    seed.approvals.submit({
      patch,
      triage: {
        mutations: [],
        overallRisk: "low",
        autoDeployable: false,
        requiresApproval: true,
        issues: [],
      },
    });
    await seed.flush();

    const adapter = createSupabaseOperatorStores(store, scopeA);
    await adapter.hydrate();
    expect(adapter.approvals.pending()).toHaveLength(1);
  });
});
