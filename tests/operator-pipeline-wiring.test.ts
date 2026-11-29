/**
 * WS1 PR 1c — async pipeline adapters and the failed-verify issue sink.
 */

import { describe, expect, it } from "vitest";
import type { CmsTarget } from "../cms/types.ts";
import { createCustomConnector, createMemoryPatchRegistry } from "../cms/index.ts";
import { createApprovalQueue } from "../healing/approval.ts";
import { createHealingEventBus, type EmitInput } from "../healing/events.ts";
import {
  createSupabaseIssueSink,
  failedVerificationIssueInput,
} from "../healing/supabase-adapters.ts";
import { runHealingPipeline } from "../healing/pipeline.ts";
import { createRollbackStore } from "../healing/rollback-store.ts";
import type { HealingEvent, HealingRunResult } from "../healing/types.ts";
import type { AuditIssue, AuditReport } from "../rules/types.ts";
import { FakeOperatorSupabase } from "./helpers/operator-fake-supabase.ts";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const PROPERTY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TARGET = "https://hotel.example/restaurant";
const NOW = "2026-11-29T09:00:00.000Z";

function report(): AuditReport {
  const issue: AuditIssue = {
    issueId: "iss_meta_desc_missing",
    category: "metadata",
    severity: "medium",
    fixable: true,
    cmsTargetField: "meta_description",
    context: {
      currentValue: "",
      selector: 'meta[name="description"]',
      recommendedAction: "add a description",
    },
  };
  return {
    auditId: "aud_wiring",
    domain: "hotel.example",
    pageUrl: TARGET,
    timestamp: NOW,
    mode: "universal",
    modeDetection: { mode: "universal", confidence: 0.9, signals: [], overridden: false },
    issues: [issue],
    summary: {
      totalIssues: 1,
      bySeverity: { critical: 0, high: 0, medium: 1, low: 0, info: 0 },
      byCategory: {},
      score: 70,
    },
  };
}

function connector() {
  const target: CmsTarget = { url: TARGET, resourceId: "1" };
  return createCustomConnector({
    clientId: "client-1",
    target,
    registry: createMemoryPatchRegistry(),
    fetchImpl: async () => ({ ok: true, status: 200 }) as Response,
    now: () => NOW,
  });
}

/** Wrap the in-memory references in promises to mimic the Supabase adapters. */
function asyncDeps() {
  const queue = createApprovalQueue();
  const rollbackStore = createRollbackStore();
  const events = createHealingEventBus(() => NOW);
  let recorded: Awaited<ReturnType<typeof rollbackStore.record>> | null = null;
  return {
    events: {
      async emit(input: EmitInput) {
        await Promise.resolve();
        return events.emit(input);
      },
      async all() {
        await Promise.resolve();
        return events.all();
      },
      async byType(type: Parameters<typeof events.byType>[0]) {
        return events.byType(type);
      },
      async alerts() {
        return events.alerts();
      },
      subscribe: events.subscribe.bind(events),
    },
    queue: {
      async submit(input: Parameters<typeof queue.submit>[0]) {
        await Promise.resolve();
        return queue.submit(input);
      },
      async get(id: string) {
        return queue.get(id);
      },
      async list() {
        return queue.list();
      },
      async pending() {
        return queue.pending();
      },
      async decide(
        id: string,
        status: "approved" | "rejected" | "edited",
        note?: string,
        at?: string,
      ) {
        return queue.decide(id, status, note, at);
      },
    },
    rollbackStore: {
      async record(input: Parameters<typeof rollbackStore.record>[0]) {
        await Promise.resolve();
        recorded = rollbackStore.record(input);
        return recorded;
      },
      async get(id: string) {
        return rollbackStore.get(id);
      },
      async latest(targetUrl: string) {
        return rollbackStore.latest(targetUrl);
      },
      async history(targetUrl: string) {
        return rollbackStore.history(targetUrl);
      },
      async size() {
        return rollbackStore.size();
      },
    },
    snapshotId: () => recorded?.id,
  };
}

function failedResult(): HealingRunResult {
  return {
    runId: "heal_1",
    targetUrl: TARGET,
    patchId: "ptch_1",
    status: "rolled_back",
    approval: {
      id: "apr_1",
      patchId: "ptch_1",
      targetUrl: TARGET,
      triage: {
        mutations: [],
        overallRisk: "low",
        autoDeployable: true,
        requiresApproval: false,
        issues: [],
      },
      diff: [],
      status: "auto_approved",
      reason: "auto",
      createdAt: NOW,
    },
    deployment: null,
    verification: {
      url: TARGET,
      status: 200,
      httpOk: true,
      domMatches: false,
      jsonLdValid: true,
      checks: [],
      jsonLd: null,
      errors: ["meta description did not match"],
      verifiedAt: NOW,
    },
    snapshotId: "snap_1",
    events: [],
    startedAt: NOW,
    finishedAt: NOW,
  };
}

function seededClient(): FakeOperatorSupabase {
  const client = new FakeOperatorSupabase();
  client.seed("properties", { id: PROPERTY_A, client_id: TENANT_A });
  client.seed("properties", { id: PROPERTY_B, client_id: TENANT_B });
  return client;
}

describe("WS1 PR 1c — pipeline accepts async durable adapters", () => {
  it("awaits queue/store/events and attributes every event to its own run", async () => {
    const deps = asyncDeps();
    const result = await runHealingPipeline({
      report: report(),
      connector: connector(),
      policy: { enabled: true, maxRisk: "medium" },
      events: deps.events,
      queue: deps.queue,
      rollbackStore: deps.rollbackStore,
      now: () => NOW,
    });
    expect(result.status).toBe("deployed");
    expect(result.snapshotId).toBe(deps.snapshotId());
    expect(result.events.length).toBeGreaterThan(4);
    expect(result.events.every((event: HealingEvent) => event.runId === result.runId)).toBe(true);
    expect(result.events.map((event) => event.type)).toContain("deployed");
  });

  it("awaits onPatch before returning (a durable patch sink cannot be lost)", async () => {
    const seen: string[] = [];
    const result = await runHealingPipeline({
      report: report(),
      connector: connector(),
      policy: { enabled: true, maxRisk: "medium" },
      onPatch: async (patch) => {
        await Promise.resolve();
        seen.push(patch.patchId);
      },
      now: () => NOW,
    });
    expect(result.status).toBe("deployed");
    expect(seen).toEqual([result.patchId]);
  });
});

describe("WS1 PR 1c — failed verification opens a healing issue", () => {
  it("derives a stable issue key from the failed checks", () => {
    const first = failedVerificationIssueInput(failedResult());
    const second = failedVerificationIssueInput(failedResult());
    expect(first).toEqual(second);
    expect(first.issueKey).toMatch(/^verify_failed:[0-9a-f]+$/);
    expect(first.category).toBe("verification_failed");
    expect(first.evidence).toMatchObject({ status: "rolled_back", snapshotId: "snap_1" });
  });

  it("opens one issue, then reopens it on a repeat failure", async () => {
    const client = seededClient();
    const sink = await createSupabaseIssueSink({ client, tenantId: TENANT_A, propertyId: PROPERTY_A });
    const first = await sink.openFailedVerificationIssue(failedVerificationIssueInput(failedResult()));
    expect(first.status).toBe("open");
    const again = await sink.openFailedVerificationIssue(failedVerificationIssueInput(failedResult()));
    expect(again.status).toBe("reopened");
    expect(again.id).toBe(first.id);
    expect(client.tables.get("healing_issues")).toHaveLength(1);
    expect(client.tables.get("healing_issues")?.[0]).toMatchObject({
      status: "reopened",
      tenant_id: TENANT_A,
      property_id: PROPERTY_A,
    });
  });

  it("cannot see or write another tenant's issues", async () => {
    const client = seededClient();
    const sinkA = await createSupabaseIssueSink({ client, tenantId: TENANT_A, propertyId: PROPERTY_A });
    const sinkB = await createSupabaseIssueSink({ client, tenantId: TENANT_B, propertyId: PROPERTY_B });
    const first = await sinkA.openFailedVerificationIssue(failedVerificationIssueInput(failedResult()));
    const other = await sinkB.openFailedVerificationIssue(failedVerificationIssueInput(failedResult()));
    expect(other.id).not.toBe(first.id);
    const rows = client.tables.get("healing_issues") ?? [];
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === first.id)).toMatchObject({ tenant_id: TENANT_A });
    expect(rows.find((row) => row.id === other.id)).toMatchObject({ tenant_id: TENANT_B });
  });

  it("rejects a property that does not belong to the tenant", async () => {
    const client = seededClient();
    await expect(
      createSupabaseIssueSink({ client, tenantId: TENANT_A, propertyId: PROPERTY_B }),
    ).rejects.toThrow(/does not belong/);
  });
});
