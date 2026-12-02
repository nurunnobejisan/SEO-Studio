/**
 * WS1 PR 1d — tenant-scoped Operator API (state, schedule config, rollback,
 * digest). Every route derives tenant/property from the signed-in principal and
 * rejects a foreign property with 404 rather than leaking an empty result.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as stateGet } from "../src/app/api/operator/state/route.ts";
import { GET as propertiesGet } from "../src/app/api/operator/properties/route.ts";
import { POST as schedulePost } from "../src/app/api/operator/schedules/route.ts";
import { POST as rollbackPost } from "../src/app/api/operator/deployments/[id]/rollback/route.ts";
import { GET as digestGet, POST as digestPost } from "../src/app/api/operator/digest/route.ts";
import { setOperatorClientForTests } from "../src/lib/operator/scope.ts";
import { setRestoreForTests } from "../src/lib/operator/rollback.ts";
import { FakeOperatorSupabase } from "./helpers/operator-fake-supabase.ts";

const ORG_A = "org_a";
const ORG_B = "org_b";
const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const PROPERTY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const URL_A = "https://a.example/hotel";
const URL_B = "https://b.example/hotel";
const SNAPSHOT_A = { title: "Exact A", meta_description: "A description", og: { title: "A" } };
const SNAPSHOT_B = { title: "Exact B", meta_description: "B description", og: { title: "B" } };
const ENV_SNAPSHOT = { ...process.env };

function request(method: string, url: string, org?: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      ...(org ? { cookie: `cw_actor_id=user-${org}; cw_actor_role=admin; cw_actor_org=${org}` } : {}),
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function seeded(): FakeOperatorSupabase {
  const client = new FakeOperatorSupabase();
  for (const [org, tenant, property, url, snapshot] of [
    [ORG_A, TENANT_A, PROPERTY_A, URL_A, SNAPSHOT_A],
    [ORG_B, TENANT_B, PROPERTY_B, URL_B, SNAPSHOT_B],
  ] as const) {
    client.seed("properties", { id: property, client_id: tenant });
    client.seed("client_members", { organization_id: org, client_id: tenant });
    client.seed("operator_schedules", {
      tenant_id: tenant,
      property_id: property,
      target_url: url,
      cron: "0 3 * * *",
      preset: "daily",
      enabled: false,
      autopilot_policy: { enabled: false, maxRisk: "low" },
    });
    client.seed("fix_proposals", {
      tenant_id: tenant,
      property_id: property,
      target_url: url,
      diff: [],
      triage: {},
      risk: "low",
      status: "pending",
      created_at: "2026-11-29T10:00:00.000Z",
    });
    client.seed("healing_issues", {
      tenant_id: tenant,
      property_id: property,
      issue_key: "verify_failed:1",
      category: "verification_failed",
      risk: "low",
      status: "open",
      evidence: {},
      first_seen_at: "2026-11-29T10:00:00.000Z",
    });
    client.seed("operator_events", {
      tenant_id: tenant,
      property_id: property,
      type: "alert",
      level: "error",
      message: `alert for ${org}`,
      at: "2026-11-29T10:00:00.000Z",
    });
    const snap = client.seed("rollback_snapshots", {
      tenant_id: tenant,
      property_id: property,
      target_url: url,
      platform: "custom",
      version: 1,
      snapshot,
    });
    client.seed("deployments", {
      tenant_id: tenant,
      property_id: property,
      cms_target: url,
      snapshot_id: snap.id,
      status: "deployed",
      applied: 1,
      errors: [],
      created_at: "2026-11-29T10:00:00.000Z",
    });
  }
  return client;
}

beforeEach(() => {
  process.env.PLATFORM_DEV_AUTH = "1";
});
afterEach(() => {
  setOperatorClientForTests(null);
  setRestoreForTests(null);
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) delete process.env[key];
  }
  Object.assign(process.env, ENV_SNAPSHOT);
});

describe("WS1 PR 1d — operator state API", () => {
  it("returns only the caller's tenant rows and rejects foreign/unauthenticated access", async () => {
    const client = seeded();
    setOperatorClientForTests(client);

    const a = await stateGet(request("GET", `http://localhost/api/operator/state?propertyId=${PROPERTY_A}`, ORG_A));
    expect(a.status).toBe(200);
    const bodyA = (await a.json()) as { state: { proposals: Array<{ targetUrl: string }>; issues: unknown[]; events: Array<{ message: string }> } };
    expect(bodyA.state.proposals).toHaveLength(1);
    expect(bodyA.state.proposals[0]?.targetUrl).toBe(URL_A);
    expect(bodyA.state.issues).toHaveLength(1);
    expect(bodyA.state.events.every((event) => event.message.includes(ORG_A))).toBe(true);

    const b = await stateGet(request("GET", `http://localhost/api/operator/state?propertyId=${PROPERTY_B}`, ORG_B));
    expect(b.status).toBe(200);
    const bodyB = (await b.json()) as { state: { proposals: Array<{ targetUrl: string }> } };
    expect(bodyB.state.proposals[0]?.targetUrl).toBe(URL_B);

    const foreign = await stateGet(request("GET", `http://localhost/api/operator/state?propertyId=${PROPERTY_A}`, ORG_B));
    expect(foreign.status).toBe(404);
    const unmapped = await stateGet(request("GET", `http://localhost/api/operator/state?propertyId=${PROPERTY_A}`));
    expect(unmapped.status).toBe(404);
  });
});

describe("WS1 PR 1d — property picker", () => {
  it("lists only properties of the caller's organizations", async () => {
    const client = seeded();
    setOperatorClientForTests(client);

    const a = await propertiesGet(request("GET", "http://localhost/api/operator/properties", ORG_A));
    expect(a.status).toBe(200);
    const bodyA = (await a.json()) as { properties: Array<{ id: string; name: string; url: string }> };
    expect(bodyA.properties.map((item) => item.id)).toEqual([PROPERTY_A]);

    const b = await propertiesGet(request("GET", "http://localhost/api/operator/properties", ORG_B));
    const bodyB = (await b.json()) as { properties: Array<{ id: string }> };
    expect(bodyB.properties.map((item) => item.id)).toEqual([PROPERTY_B]);

    const unmapped = await propertiesGet(request("GET", "http://localhost/api/operator/properties"));
    expect(unmapped.status).toBe(200);
    expect(((await unmapped.json()) as { properties: unknown[] }).properties).toEqual([]);
  });
});

describe("WS1 PR 1d — schedule configuration", () => {
  it("defaults autopilot off and upserts by preset within the tenant", async () => {
    const client = seeded();
    setOperatorClientForTests(client);
    const response = await schedulePost(
      request("POST", "http://localhost/api/operator/schedules", ORG_A, {
        propertyId: PROPERTY_A,
        targetUrl: URL_A,
        cron: "0 4 * * *",
        preset: "daily",
        enabled: true,
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { schedule: { enabled: boolean; autopilotPolicy: { enabled: boolean; maxRisk: string }; cron: string } };
    expect(body.schedule).toMatchObject({
      enabled: true,
      autopilotPolicy: { enabled: false, maxRisk: "low" },
      cron: "0 4 * * *",
    });
    expect(client.tables.get("operator_schedules")).toHaveLength(2);
  });

  it("rejects invalid cron and cross-tenant schedule ids", async () => {
    const client = seeded();
    setOperatorClientForTests(client);
    const scheduleA = client.tables.get("operator_schedules")!.find((row) => row.tenant_id === TENANT_A)!;

    const badCron = await schedulePost(
      request("POST", "http://localhost/api/operator/schedules", ORG_A, {
        propertyId: PROPERTY_A,
        targetUrl: URL_A,
        cron: "nope",
        enabled: false,
      }),
    );
    expect(badCron.status).toBe(400);

    const foreign = await schedulePost(
      request("POST", "http://localhost/api/operator/schedules", ORG_A, {
        propertyId: PROPERTY_A,
        scheduleId: String(scheduleBId(client)),
        targetUrl: URL_A,
        cron: "0 3 * * *",
        enabled: false,
      }),
    );
    expect(foreign.status).toBe(404);
    expect(String(scheduleA.id)).toBeTruthy();
  });
});

function scheduleBId(client: FakeOperatorSupabase): unknown {
  return client.tables.get("operator_schedules")!.find((row) => row.tenant_id === TENANT_B)?.id;
}

describe("WS1 PR 1d — one-click rollback", () => {
  it("restores the exact snapshot, records the rollback once, and blocks foreign tenants", async () => {
    const client = seeded();
    setOperatorClientForTests(client);
    const restored: Array<{ targetUrl: string; snapshot: Record<string, unknown> }> = [];
    setRestoreForTests(async (targetUrl, snapshot) => {
      restored.push({ targetUrl, snapshot });
    });
    const deployment = client.tables.get("deployments")!.find((row) => row.tenant_id === TENANT_A)!;

    const response = await rollbackPost(
      request("POST", `http://localhost/api/operator/deployments/${String(deployment.id)}/rollback`, ORG_A, {
        propertyId: PROPERTY_A,
      }),
      { params: { id: String(deployment.id) } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { rollback: { deduplicated: boolean; status: string } };
    expect(body.rollback).toMatchObject({ deduplicated: false, status: "rolled_back" });
    expect(restored).toEqual([{ targetUrl: URL_A, snapshot: SNAPSHOT_A }]);
    expect(client.tables.get("deployments")!.find((row) => row.id === deployment.id)).toMatchObject({
      status: "rolled_back",
    });
    expect(client.tables.get("operator_events")?.some((row) => row.type === "rolled_back" && row.tenant_id === TENANT_A)).toBe(true);

    const again = await rollbackPost(
      request("POST", `http://localhost/api/operator/deployments/${String(deployment.id)}/rollback`, ORG_A, {
        propertyId: PROPERTY_A,
      }),
      { params: { id: String(deployment.id) } },
    );
    expect(((await again.json()) as { rollback: { deduplicated: boolean } }).rollback.deduplicated).toBe(true);
    expect(restored).toHaveLength(1);

    const foreign = await rollbackPost(
      request("POST", `http://localhost/api/operator/deployments/${String(deployment.id)}/rollback`, ORG_B, {
        propertyId: PROPERTY_B,
      }),
      { params: { id: String(deployment.id) } },
    );
    expect(foreign.status).toBe(404);
  });

  it("does not record a rollback when the connector restore fails", async () => {
    const client = seeded();
    setOperatorClientForTests(client);
    setRestoreForTests(async () => {
      throw new Error("CMS unavailable");
    });
    const deployment = client.tables.get("deployments")!.find((row) => row.tenant_id === TENANT_B)!;
    const response = await rollbackPost(
      request("POST", `http://localhost/api/operator/deployments/${String(deployment.id)}/rollback`, ORG_B, {
        propertyId: PROPERTY_B,
      }),
      { params: { id: String(deployment.id) } },
    );
    expect(response.status).toBe(500);
    expect(client.tables.get("deployments")!.find((row) => row.id === deployment.id)).toMatchObject({
      status: "deployed",
    });
  });
});

describe("WS1 PR 1d — digest", () => {
  it("builds a tenant-only preview and validates recipients", async () => {
    const client = seeded();
    setOperatorClientForTests(client);

    const a = await digestGet(request("GET", `http://localhost/api/operator/digest?propertyId=${PROPERTY_A}`, ORG_A));
    expect(a.status).toBe(200);
    const bodyA = (await a.json()) as {
      digest: { body: string; counts: { proposals: number; issues: number } };
      compose: { mailtoUrl: string };
    };
    expect(bodyA.digest.counts).toMatchObject({ proposals: 1, issues: 1 });
    expect(bodyA.digest.body).toContain(URL_A);
    expect(bodyA.digest.body).not.toContain(URL_B);
    expect(bodyA.compose.mailtoUrl).toContain("mailto:");

    const bad = await digestPost(
      request("POST", "http://localhost/api/operator/digest", ORG_A, {
        propertyId: PROPERTY_A,
        enabled: true,
        recipients: ["not-an-email"],
      }),
    );
    expect(bad.status).toBe(400);

    const saved = await digestPost(
      request("POST", "http://localhost/api/operator/digest", ORG_A, {
        propertyId: PROPERTY_A,
        enabled: true,
        recipients: ["ops@example.com"],
      }),
    );
    expect(saved.status).toBe(200);
    expect(client.tables.get("operator_digest_preferences")?.[0]).toMatchObject({
      tenant_id: TENANT_A,
      property_id: PROPERTY_A,
      enabled: true,
    });

    const foreign = await digestPost(
      request("POST", "http://localhost/api/operator/digest", ORG_B, {
        propertyId: PROPERTY_A,
        enabled: true,
        recipients: ["ops@example.com"],
      }),
    );
    expect(foreign.status).toBe(404);
  });
});
