/**
 * WS1 PR 1c — two-tenant loop on a fake CMS:
 * watch → detect → triage → draft → approve → deploy → re-verify → issue/learn.
 * This is the executable version of the ADR §3 acceptance scenario; lease
 * overlap and the 10-due-schedule budget are covered in tests/operator-tick.test.ts.
 */

import { describe, expect, it } from "vitest";
import { createCustomConnector, createMemoryPatchRegistry } from "../cms/index.ts";
import type { CmsTarget } from "../cms/types.ts";
import {
  createSupabaseApprovalQueue,
  createSupabaseDeploymentRecorder,
  createSupabaseHealingEventBus,
  createSupabaseIssueSink,
  createSupabaseRollbackStore,
  failedVerificationIssueInput,
} from "../healing/supabase-adapters.ts";
import type { AuditIssue, AuditReport } from "../rules/types.ts";
import { createHealingRunner } from "../platform/worker.ts";
import type { Principal } from "../platform/index.ts";
import { decideOperatorProposal } from "../src/lib/operator/decision.ts";
import { FakeOperatorSupabase } from "./helpers/operator-fake-supabase.ts";

const ORG_A = "org_a";
const ORG_B = "org_b";
const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const PROPERTY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const URL_A = "https://a.example/hotel";
const URL_B = "https://b.example/hotel";
const NOW = "2026-11-29T10:00:00.000Z";

function report(url: string): AuditReport {
  const issue: AuditIssue = {
    issueId: "iss_meta_desc_missing",
    category: "metadata",
    severity: "medium",
    fixable: true,
    cmsTargetField: "meta_description",
    context: { currentValue: "", selector: 'meta[name="description"]', recommendedAction: "fix" },
  };
  return {
    auditId: "aud_e2e",
    domain: new URL(url).host,
    pageUrl: url,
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

function connectorFor(url: string, ok: boolean) {
  const target: CmsTarget = { url, resourceId: "1" };
  const registry = createMemoryPatchRegistry();
  return {
    registry,
    connector: createCustomConnector({
      clientId: "client",
      target,
      registry,
      // A stale/failed edge response forces the failed-verification branch.
      fetchImpl: async () => ({ ok, status: ok ? 200 : 503 }) as Response,
      now: () => NOW,
    }),
  };
}

function seeded() {
  const client = new FakeOperatorSupabase();
  for (const [tenant, property] of [
    [TENANT_A, PROPERTY_A],
    [TENANT_B, PROPERTY_B],
  ]) {
    client.seed("properties", { id: property, client_id: tenant });
    client.seed("client_members", { organization_id: tenant === TENANT_A ? ORG_A : ORG_B, client_id: tenant });
  }
  return client;
}

async function runFor(client: FakeOperatorSupabase, url: string, tenant: string, property: string, verifyOk: boolean) {
  const scope = { client, tenantId: tenant, propertyId: property };
  const [events, approvals, rollbackStore, issueSink, deployments] = await Promise.all([
    createSupabaseHealingEventBus(scope),
    createSupabaseApprovalQueue(scope),
    createSupabaseRollbackStore(scope),
    createSupabaseIssueSink(scope),
    createSupabaseDeploymentRecorder(scope),
  ]);
  const { registry, connector } = connectorFor(url, verifyOk);
  const runner = createHealingRunner({
    resolveConnector: () => connector,
    resolveReport: async () => report(url),
    events,
    approvals,
    rollbackStore,
    policy: { enabled: true, maxRisk: "low" },
    now: () => NOW,
    onResult: async (result) => {
      await deployments.record(result);
      if (result.status === "rolled_back" && result.verification) {
        await issueSink.openFailedVerificationIssue(failedVerificationIssueInput(result));
      }
    },
  });
  const result = await runner({
    id: `run-${tenant}`,
    scheduleId: null,
    targetUrl: url,
    trigger: "cron",
    dueAt: NOW,
  });
  return { result, registry, events };
}

describe("WS1 PR 1c — two-tenant end-to-end loop", () => {
  it("deploys for tenant A, opens a new issue for failed tenant B, then learns from rejection", async () => {
    const client = seeded();

    const a = await runFor(client, URL_A, TENANT_A, PROPERTY_A, true);
    expect(a.result.status).toBe("deployed");
    expect(a.result.verification?.httpOk).toBe(true);
    expect(a.registry.get(URL_A)).not.toBeNull();
    expect(client.tables.get("healing_issues") ?? []).toHaveLength(0);
    expect(client.tables.get("deployments") ?? []).toMatchObject([
      { tenant_id: TENANT_A, property_id: PROPERTY_A, status: "deployed", cms_target: URL_A },
    ]);

    const b = await runFor(client, URL_B, TENANT_B, PROPERTY_B, false);
    expect(b.result.status).toBe("rolled_back");
    expect(b.result.verification?.httpOk).toBe(false);
    expect(b.registry.get(URL_B)).toBeNull(); // exact pre-change snapshot restored
    const issues = client.tables.get("healing_issues") ?? [];
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      tenant_id: TENANT_B,
      property_id: PROPERTY_B,
      status: "open",
      category: "verification_failed",
    });
    // ADR §3 acceptance: the failed re-verification marks the deployment failed
    // (and it is still rolled back exactly), never reported as a success.
    expect(client.tables.get("deployments") ?? []).toMatchObject([
      { tenant_id: TENANT_A, property_id: PROPERTY_A, status: "deployed" },
      { tenant_id: TENANT_B, property_id: PROPERTY_B, status: "failed" },
    ]);

    // Tenant A cannot read tenant B's proposal through its own queue.
    const approvalsA = await createSupabaseApprovalQueue({
      client,
      tenantId: TENANT_A,
      propertyId: PROPERTY_A,
    });
    const proposalB = (client.tables.get("fix_proposals") ?? []).find(
      (row) => row.tenant_id === TENANT_B,
    );
    expect(proposalB).toBeTruthy();
    expect(await approvalsA.get(String(proposalB!.id))).toBeNull();

    // The failed run was auto-approved, so simulate the follow-up human-review
    // proposal (same property) that the operator rejects. In production this is
    // the queued fix from a policy-disabled run.
    const reviewProposalId = "apr_review_b";
    client.seed("fix_proposals", {
      id: reviewProposalId,
      tenant_id: TENANT_B,
      property_id: PROPERTY_B,
      patch_id: "ptch_review_b",
      target_url: URL_B,
      triage: { mutations: [], overallRisk: "low", autoDeployable: true, requiresApproval: false, issues: [] },
      diff: [{ field: "meta_description", before: "", after: "Another attempt" }],
      risk: "low",
      status: "pending",
      rationale: "awaiting operator",
      created_at: NOW,
    });
    expect(await approvalsA.get(reviewProposalId)).toBeNull();

    const principalB: Principal = { id: "b", role: "admin", organizationId: ORG_B };
    const learned = await decideOperatorProposal({ client }, principalB, {
      proposalId: reviewProposalId,
      propertyId: PROPERTY_B,
      decision: "rejected",
      note: "fix made the page worse",
      at: NOW,
    });
    expect(learned.trainingTripleId).toBeTruthy();
    const triples = client.tables.get("training_triples") ?? [];
    expect(triples).toHaveLength(1);
    expect(triples[0]).toMatchObject({
      tenant_id: TENANT_B,
      property_id: PROPERTY_B,
      quality: "raw",
      provenance: "estimated",
      human_reviewed: false,
      decision: "rejected",
    });

    const eventsByTenant = client.tables.get("operator_events") ?? [];
    expect(eventsByTenant.filter((row) => row.tenant_id === TENANT_A).length).toBeGreaterThan(0);
    expect(eventsByTenant.filter((row) => row.tenant_id === TENANT_B).length).toBeGreaterThan(0);
    expect(eventsByTenant.every((row) => Boolean(row.tenant_id) && Boolean(row.property_id))).toBe(true);
  });
});
