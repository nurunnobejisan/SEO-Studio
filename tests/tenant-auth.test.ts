import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { handlePropertySearchGet } from "@/lib/properties-search";
import { POST as sessionPost } from "@/app/api/platform/session/route";
import {
  getPropertyProfile,
  listClients,
  listProperties,
  resetPropertyMemoryStoreForTests,
  searchPropertiesForTenant,
  upsertClient,
  upsertPropertyProfile,
} from "@/core/property";
import {
  principalFromRequest,
  resolveAuthorizedTenant,
  verifySupabaseAuthJwt,
} from "@/lib/platform/auth";
import { createSessionToken } from "@/lib/platform/session";

const ENV_SNAPSHOT = { ...process.env };
const TEST_SECRET = "test-session-secret-0123456789abcdef0123456789";

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ENV_SNAPSHOT);
}

describe("W0.3 — Multi-tenant isolation & fail-closed authentication", () => {
  beforeEach(() => {
    resetPropertyMemoryStoreForTests();
    process.env.PLATFORM_SESSION_SECRET = TEST_SECRET;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.PLATFORM_DEV_AUTH;
  });

  afterEach(() => {
    resetPropertyMemoryStoreForTests();
    restoreEnv();
  });

  it("isolates tenant_a and tenant_b properties and clients across read/search operations", async () => {
    const clientA = await upsertClient(
      { name: "Tenant A Hospitality", industry: "Hotels" },
      { tenantId: "tenant_a" }
    );
    const clientB = await upsertClient(
      { name: "Tenant B Hospitality", industry: "Resorts" },
      { tenantId: "tenant_b" }
    );

    expect(await listClients("tenant_a")).toHaveLength(1);
    expect((await listClients("tenant_a"))[0]?.name).toBe("Tenant A Hospitality");
    expect((await listClients("tenant_b")).map((c) => c.id)).not.toContain(clientA.id);
    expect((await listClients("tenant_a")).map((c) => c.id)).not.toContain(clientB.id);

    const propA = await upsertPropertyProfile(
      {
        clientId: clientA.id,
        name: "Tenant A Alpine Inn",
        brand: "Alpine",
        city: "Portland",
        state: "OR",
        url: "https://tenant-a-inn.example.com",
        allowedLocations: [],
        excludedLocations: [],
      },
      [],
      { tenantId: "tenant_a" }
    );

    const propB = await upsertPropertyProfile(
      {
        clientId: clientB.id,
        name: "Tenant B Coastal Lodge",
        brand: "Coastal",
        city: "Seattle",
        state: "WA",
        url: "https://tenant-b-lodge.example.com",
        allowedLocations: [],
        excludedLocations: [],
      },
      [],
      { tenantId: "tenant_b" }
    );

    expect(propA.propertyId).toBeTruthy();
    expect(propB.propertyId).toBeTruthy();

    // Cross-tenant point lookup must return null (tenant B cannot read tenant A).
    expect(await getPropertyProfile(propA.propertyId!, "tenant_a")).not.toBeNull();
    expect(await getPropertyProfile(propA.propertyId!, "tenant_b")).toBeNull();
    expect(await getPropertyProfile(propB.propertyId!, "tenant_a")).toBeNull();

    // Tenant search returns strictly the caller's tenant.
    const searchA = await searchPropertiesForTenant({ tenantId: "tenant_a" });
    const searchB = await searchPropertiesForTenant({ tenantId: "tenant_b" });
    expect(searchA.matches.map((m) => m.name)).toEqual(["Tenant A Alpine Inn"]);
    expect(searchB.matches.map((m) => m.name)).toEqual(["Tenant B Coastal Lodge"]);
    expect(await listProperties(undefined, "tenant_c")).toEqual([]);
  });

  it("validates Supabase JWT via Auth API + active organization_memberships and ignores user_metadata", async () => {
    const env = {
      SUPABASE_URL: "https://demo-project.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key-secret",
    };
    const sampleJwt = "header.payload.signature";

    const mockFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "user-uuid-1",
            email: "manager@tenant-a.example.com",
            user_metadata: { organization_id: "spoofed_org" },
            app_metadata: {},
          }),
          { status: 200 }
        );
      }
      if (url.includes("/rest/v1/organization_memberships")) {
        return new Response(
          JSON.stringify([{ organization_id: "org_alpha", role: "specialist" }]),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const identity = await verifySupabaseAuthJwt(sampleJwt, null, mockFetch as typeof fetch, env);
    expect(identity).toEqual({
      id: "manager@tenant-a.example.com",
      role: "specialist",
      organizationId: "org_alpha",
      authorizedOrganizations: ["org_alpha"],
    });

    // Requesting spoofed_org fails tenant authorization (403 Forbidden).
    const denied = resolveAuthorizedTenant(identity!, "spoofed_org");
    expect(denied.ok).toBe(false);
    expect(denied.status).toBe(403);

    // Requesting matching org_alpha succeeds (200).
    const allowed = resolveAuthorizedTenant(identity!, "org_alpha");
    expect(allowed).toEqual({ ok: true, status: 200, tenantId: "org_alpha" });

    // If user_metadata claims an org without membership/app_metadata, principal has no organizationId and fails closed (403).
    const noOrgFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "user-uuid-2",
            user_metadata: { organization_id: "spoofed_org" },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    };
    const noOrgIdentity = await verifySupabaseAuthJwt(
      sampleJwt,
      null,
      noOrgFetch as typeof fetch,
      env
    );
    expect(noOrgIdentity?.organizationId).toBeUndefined();
    expect(resolveAuthorizedTenant(noOrgIdentity!, "spoofed_org").status).toBe(403);

    // Rejected/invalid JWT returns null principal.
    const invalidJwtFetch = async () => new Response("Invalid JWT", { status: 401 });
    expect(
      await verifySupabaseAuthJwt(sampleJwt, null, invalidJwtFetch as typeof fetch, env)
    ).toBeNull();
  });

  it("enforces fail-closed auth and tenant isolation on GET /api/properties/search", async () => {
    await upsertPropertyProfile(
      {
        name: "Alpha Tower Suites",
        brand: "Alpha",
        city: "Austin",
        state: "TX",
        url: "https://alpha-tower.example.com",
        allowedLocations: [],
        excludedLocations: [],
      },
      [],
      { tenantId: "org_a" }
    );
    await upsertPropertyProfile(
      {
        name: "Beta Garden Inn",
        brand: "Beta",
        city: "Denver",
        state: "CO",
        url: "https://beta-garden.example.com",
        allowedLocations: [],
        excludedLocations: [],
      },
      [],
      { tenantId: "org_b" }
    );

    // 1. Unauthenticated request passing tenantId -> 401
    const unauthTenant = await handlePropertySearchGet(
      new Request("http://localhost:3000/api/properties/search?tenantId=org_a")
    );
    expect(unauthTenant.status).toBe(401);

    // 2. Explicit invalid Bearer token -> 401 (never downgrades silently to demo)
    const badBearer = await handlePropertySearchGet(
      new Request("http://localhost:3000/api/properties/search", {
        headers: { authorization: "Bearer header.forged.sig" },
      }),
      { verifySupabaseJwt: async () => null }
    );
    expect(badBearer.status).toBe(401);

    // 3. Authenticated caller from org_a asking for org_b -> 403
    const tokenA = await createSessionToken({
      id: "ops-a@example.com",
      role: "admin",
      organizationId: "org_a",
    });
    const crossTenantRes = await handlePropertySearchGet(
      new Request("http://localhost:3000/api/properties/search?tenantId=org_b", {
        headers: { cookie: `cw_session=${encodeURIComponent(tokenA)}` },
      })
    );
    expect(crossTenantRes.status).toBe(403);

    // 4. Authenticated caller from org_a sees strictly org_a rows
    const validRes = await handlePropertySearchGet(
      new Request("http://localhost:3000/api/properties/search", {
        headers: { cookie: `cw_session=${encodeURIComponent(tokenA)}` },
      })
    );
    expect(validRes.status).toBe(200);
    const validJson = (await validRes.json()) as {
      source: string;
      tenantId: string;
      matches: Array<{ name: string }>;
    };
    expect(validJson.source).toBe("tenant");
    expect(validJson.tenantId).toBe("org_a");
    expect(validJson.matches.map((m) => m.name)).toEqual(["Alpha Tower Suites"]);

    // 5. Verified Supabase JWT principal returns strictly org_b rows and never org_a
    const jwtRes = await handlePropertySearchGet(
      new Request("http://localhost:3000/api/properties/search", {
        headers: { authorization: "Bearer aaa.bbb.ccc" },
      }),
      {
        verifySupabaseJwt: async () => ({
          id: "user-b@example.com",
          role: "specialist",
          organizationId: "org_b",
        }),
      }
    );
    expect(jwtRes.status).toBe(200);
    const jwtJson = (await jwtRes.json()) as {
      source: string;
      tenantId: string;
      matches: Array<{ name: string }>;
    };
    expect(jwtJson.tenantId).toBe("org_b");
    expect(jwtJson.matches.map((m) => m.name)).toEqual(["Beta Garden Inn"]);
  });

  it("includes configured organizationId when minting operator cw_session cookies", async () => {
    process.env.PLATFORM_OPERATOR_TOKEN = "operator-secret-token-at-least-32-chars-long";
    process.env.PLATFORM_OPERATOR_ORG = "org_operator_hq";

    const req = new NextRequest("http://localhost:3000/api/platform/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: "operator-secret-token-at-least-32-chars-long",
        role: "admin",
      }),
    });

    const res = await sessionPost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      authenticated: boolean;
      principal: { id: string; role: string; organizationId: string };
    };
    expect(json.authenticated).toBe(true);
    expect(json.principal.organizationId).toBe("org_operator_hq");

    const setCookie = res.headers.get("set-cookie") ?? "";
    const resolved = await principalFromRequest({
      header: (name) => (name === "cookie" ? setCookie : null),
    });
    expect(resolved.organizationId).toBe("org_operator_hq");
  });
});
