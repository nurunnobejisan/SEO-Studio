/**
 * WS1 PR 1c — reject/edit decisions produce exactly one raw training triple.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import type { ApprovalRequest } from "../healing/types.ts";
import type { Principal } from "../platform/index.ts";
import { buildOperatorDecisionTriple, createSupabaseDecisionSink } from "../src/lib/operator/learning.ts";
import {
  decideOperatorProposal,
  setOperatorDecisionDepsForTests,
} from "../src/lib/operator/decision.ts";
import { POST as decideRoute } from "../src/app/api/operator/approvals/[id]/decide/route.ts";
import { FakeOperatorSupabase } from "./helpers/operator-fake-supabase.ts";

const ORG_A = "org_a";
const ORG_B = "org_b";
const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const PROPERTY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TARGET = "https://hotel.example/restaurant";
const AT = "2026-11-29T09:30:00.000Z";

const principalA: Principal = { id: "user-a", role: "admin", organizationId: ORG_A };
const principalB: Principal = { id: "user-b", role: "admin", organizationId: ORG_B };

function approval(id = "apr_1"): ApprovalRequest {
  return {
    id,
    patchId: "ptch_1",
    targetUrl: TARGET,
    triage: {
      mutations: [{ field: "meta_description", risk: "low", action: "replace" }],
      overallRisk: "low",
      autoDeployable: true,
      requiresApproval: false,
      issues: [],
    },
    diff: [{
      field: "meta_description",
      action: "replace",
      before: "",
      after: "A description",
      risk: "low",
      autoApply: true,
    }],
    status: "pending",
    reason: "awaiting operator",
    createdAt: AT,
  };
}

function seededClient(): FakeOperatorSupabase {
  const client = new FakeOperatorSupabase();
  client.seed("properties", { id: PROPERTY_A, client_id: TENANT_A });
  client.seed("properties", { id: PROPERTY_B, client_id: TENANT_B });
  client.seed("client_members", { organization_id: ORG_A, client_id: TENANT_A });
  client.seed("client_members", { organization_id: ORG_B, client_id: TENANT_B });
  client.seed("fix_proposals", {
    id: "apr_1",
    tenant_id: TENANT_A,
    property_id: PROPERTY_A,
    patch_id: "ptch_1",
    target_url: TARGET,
    triage: approval().triage,
    diff: approval().diff,
    risk: "low",
    status: "pending",
    rationale: "awaiting operator",
    created_at: AT,
  });
  return client;
}

const ENV_SNAPSHOT = { ...process.env };
afterEach(() => {
  setOperatorDecisionDepsForTests(null);
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) delete process.env[key];
  }
  Object.assign(process.env, ENV_SNAPSHOT);
});

describe("WS1 PR 1c — operator decision triple shape", () => {
  it("is raw, estimated, human-unreviewed and scoped to tenant + property", () => {
    const triple = buildOperatorDecisionTriple({
      scope: { tenantId: TENANT_A, propertyId: PROPERTY_A },
      approval: approval(),
      decision: "edited",
      note: "contact me at jane@example.com",
      editedDiff: [{ field: "meta_description", before: "", after: "Edited description" }],
      at: AT,
    });
    expect(triple).toMatchObject({
      quality: "raw",
      provenance: "estimated",
      humanReviewed: false,
      source: "operator",
      decision: "edited",
      tenantId: TENANT_A,
      propertyId: PROPERTY_A,
      proposalId: "apr_1",
      consent: true,
      capturedAt: AT,
    });
    expect(JSON.stringify(triple)).not.toContain("jane@example.com");
    expect(triple.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(triple.expertFix)).toContain("Edited description");
    expect(JSON.stringify(triple.audit)).toContain("A description");
  });
});

describe("WS1 PR 1c — durable learning sink", () => {
  it("appends one triple per proposal decision and deduplicates retries", async () => {
    const client = seededClient();
    const sink = await createSupabaseDecisionSink({ client, tenantId: TENANT_A, propertyId: PROPERTY_A });
    const input = {
      scope: { tenantId: TENANT_A, propertyId: PROPERTY_A },
      approval: approval(),
      decision: "rejected" as const,
      note: "not accurate",
      at: AT,
    };
    const first = await sink.capture(input);
    const second = await sink.capture(input);
    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.id).toBe(first.id);
    expect(client.tables.get("training_triples")).toHaveLength(1);
    expect(client.tables.get("training_triples")?.[0]).toMatchObject({
      quality: "raw",
      provenance: "estimated",
      human_reviewed: false,
      tenant_id: TENANT_A,
      property_id: PROPERTY_A,
      decision: "rejected",
    });
  });

  it("rejects a property outside the tenant scope", async () => {
    const client = seededClient();
    await expect(
      createSupabaseDecisionSink({ client, tenantId: TENANT_A, propertyId: PROPERTY_B }),
    ).rejects.toThrow(/does not belong/);
  });
});

describe("WS1 PR 1c — decision path", () => {
  it("reject captures exactly one triple and blocks a second decision", async () => {
    const client = seededClient();
    const result = await decideOperatorProposal(
      { client },
      principalA,
      { proposalId: "apr_1", propertyId: PROPERTY_A, decision: "rejected", note: "wrong", at: AT },
    );
    expect(result.approval.status).toBe("rejected");
    expect(result.trainingTripleId).toBeTruthy();
    expect(result.deduplicated).toBe(false);
    expect(client.tables.get("training_triples")).toHaveLength(1);
    expect(client.tables.get("approvals")?.[0]).toMatchObject({
      decision: "rejected",
      decided_by: "operator",
    });
    await expect(
      decideOperatorProposal(
        { client },
        principalA,
        { proposalId: "apr_1", propertyId: PROPERTY_A, decision: "edited", at: AT },
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(client.tables.get("training_triples")).toHaveLength(1);
  });

  it("edit records the edited diff and captures one triple", async () => {
    const client = seededClient();
    const editedDiff = [{ field: "meta_description", before: "", after: "Human edited" }];
    const result = await decideOperatorProposal(
      { client },
      principalA,
      { proposalId: "apr_1", propertyId: PROPERTY_A, decision: "edited", note: "better", editedDiff, at: AT },
    );
    expect(result.approval.status).toBe("edited");
    expect(result.approval.diff).toEqual(editedDiff);
    expect(client.tables.get("fix_proposals")?.[0]).toMatchObject({
      status: "edited",
      human_edited: true,
    });
    expect(client.tables.get("approvals")?.[0]).toMatchObject({
      decision: "edited",
      edited_diff: editedDiff,
    });
    expect(client.tables.get("training_triples")).toHaveLength(1);
  });

  it("does not let another organization read or decide the proposal", async () => {
    const client = seededClient();
    await expect(
      decideOperatorProposal(
        { client },
        principalB,
        { proposalId: "apr_1", propertyId: PROPERTY_A, decision: "rejected", at: AT },
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(client.tables.get("training_triples") ?? []).toHaveLength(0);
    await expect(
      decideOperatorProposal(
        { client },
        principalA,
        { proposalId: "apr_1", propertyId: PROPERTY_B, decision: "rejected", at: AT },
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("WS1 PR 1c — signed-in HTTP decision route", () => {
  beforeEach(() => {
    process.env.PLATFORM_DEV_AUTH = "1";
  });

  it("rejects unauthenticated callers and cross-tenant property ids", async () => {
    const client = seededClient();
    setOperatorDecisionDepsForTests({ client });
    const unmapped = await decideRoute(
      new NextRequest("http://localhost/api/operator/approvals/apr_1/decide", {
        method: "POST",
        body: JSON.stringify({ propertyId: PROPERTY_A, decision: "rejected" }),
      }),
      { params: { id: "apr_1" } },
    );
    expect(unmapped.status).toBe(404);

    const foreign = await decideRoute(
      new NextRequest("http://localhost/api/operator/approvals/apr_1/decide", {
        method: "POST",
        headers: {
          cookie: `cw_actor_id=user-b; cw_actor_role=admin; cw_actor_org=${ORG_B}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ propertyId: PROPERTY_A, decision: "rejected" }),
      }),
      { params: { id: "apr_1" } },
    );
    expect(foreign.status).toBe(404);
    expect(client.tables.get("training_triples") ?? []).toHaveLength(0);
  });

  it("accepts an edited decision and returns the captured triple id", async () => {
    const client = seededClient();
    setOperatorDecisionDepsForTests({ client });
    const response = await decideRoute(
      new NextRequest("http://localhost/api/operator/approvals/apr_1/decide", {
        method: "POST",
        headers: {
          cookie: `cw_actor_id=user-a; cw_actor_role=admin; cw_actor_org=${ORG_A}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          propertyId: PROPERTY_A,
          decision: "edited",
          note: "human fix",
          editedDiff: [{ field: "meta_description", before: "", after: "Human fix" }],
        }),
      }),
      { params: { id: "apr_1" } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { trainingTripleId: string; approval: ApprovalRequest };
    expect(body.trainingTripleId).toBeTruthy();
    expect(body.approval.status).toBe("edited");
    expect(client.tables.get("training_triples")).toHaveLength(1);
  });
});
