import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  configured: true,
  parseOk: true,
  list: vi.fn<() => Promise<{ data: { siteEntry?: Array<{ siteUrl?: string; permissionLevel?: string }> } }>>(),
}));

vi.mock("@/core/gsc/client", () => ({
  isGoogleConfigured: () => state.configured,
  getWorkspaceAuth: () => {
    if (!state.parseOk) throw new SyntaxError("Invalid service account JSON");
    return {};
  },
  getSearchConsoleClient: () => ({ sites: { list: state.list } }),
}));

import { checkGscStatus, matchGscSite } from "@/core/gsc/status";
import { GET as gscStatusGet } from "@/app/api/gsc/status/route";
import { createSessionToken, SESSION_COOKIE } from "@/lib/platform/session";

const serviceAccount = JSON.stringify({ client_email: "seo-bot@example.iam.gserviceaccount.com", private_key: "key" });

beforeEach(() => {
  Reflect.set(process.env, "GOOGLE_SERVICE_ACCOUNT_JSON", serviceAccount);
  Reflect.deleteProperty(process.env, "GOOGLE_SERVICE_ACCOUNT_B64");
  state.configured = true;
  state.parseOk = true;
  state.list.mockReset();
});

afterEach(() => {
  Reflect.deleteProperty(process.env, "GOOGLE_SERVICE_ACCOUNT_JSON");
});

describe("GET /api/gsc/status states", () => {
  it("missing_credentials when neither env var is set", async () => {
    state.configured = false;
    Reflect.deleteProperty(process.env, "GOOGLE_SERVICE_ACCOUNT_JSON");
    const result = await checkGscStatus("https://www.example.com/");
    expect(result.state).toBe("missing_credentials");
    expect(result.nextStep).toContain("GOOGLE_SERVICE_ACCOUNT_B64");
  });

  it("invalid_credentials when the JSON cannot be parsed", async () => {
    state.parseOk = false;
    const result = await checkGscStatus();
    expect(result.state).toBe("invalid_credentials");
    expect(result.nextStep).toContain("GOOGLE_SERVICE_ACCOUNT_B64");
  });

  it("invalid_credentials when the token exchange fails", async () => {
    state.list.mockRejectedValue({ code: 401, message: "invalid_grant" });
    const result = await checkGscStatus();
    expect(result.state).toBe("invalid_credentials");
    expect(result.nextStep).toContain("token exchange");
  });

  it("no_access (with the service-account email) on 403", async () => {
    state.list.mockRejectedValue({ code: 403, message: "Forbidden" });
    const result = await checkGscStatus("https://www.example.com/");
    expect(result.state).toBe("no_access");
    expect(result.serviceAccountEmail).toBe("seo-bot@example.iam.gserviceaccount.com");
    expect(result.nextStep).toContain("Restricted user");
  });

  it("connected lists sites and matches domain properties", async () => {
    state.list.mockResolvedValue({
      data: {
        siteEntry: [
          { siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" },
          { siteUrl: "https://www.other.com/", permissionLevel: "siteFullUser" },
        ],
      },
    });
    const result = await checkGscStatus("https://www.example.com/");
    expect(result.state).toBe("connected");
    expect(result.matchedSite).toBe("sc-domain:example.com");
    expect(result.sites).toHaveLength(2);
  });

  it("no_access when the account has no property matching this site", async () => {
    state.list.mockResolvedValue({ data: { siteEntry: [{ siteUrl: "https://www.other.com/" }] } });
    const result = await checkGscStatus("https://www.example.com/");
    expect(result.state).toBe("no_access");
    expect(result.nextStep).toContain("Restricted user");
  });

  it("matches www URLs when no domain property exists", () => {
    const sites = [{ siteUrl: "https://www.example.com/", permissionLevel: "siteOwner" as const }];
    expect(matchGscSite("https://example.com/", sites)).toBe("https://www.example.com/");
  });
});

describe("GET /api/gsc/status authorization", () => {
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    bearer: process.env.SEO_STUDIO_API_BEARER_TOKEN,
    secret: process.env.PLATFORM_SESSION_SECRET,
  };

  beforeEach(() => {
    Reflect.set(process.env, "NODE_ENV", "production");
    Reflect.deleteProperty(process.env, "SEO_STUDIO_API_BEARER_TOKEN");
    Reflect.set(process.env, "PLATFORM_SESSION_SECRET", "test-session-secret-0123456789abcdef");
    state.list.mockResolvedValue({ data: { siteEntry: [] } });
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else Reflect.set(process.env, key, value);
    }
  });

  it("returns 401 without a token or session", async () => {
    const res = await gscStatusGet(new Request("http://localhost/api/gsc/status"));
    expect(res.status).toBe(401);
  });

  it("accepts the operator bearer token", async () => {
    Reflect.set(process.env, "SEO_STUDIO_API_BEARER_TOKEN", "operator-token");
    const res = await gscStatusGet(
      new Request("http://localhost/api/gsc/status", { headers: { authorization: "Bearer operator-token" } }),
    );
    expect(res.status).toBe(200);
  });

  it("accepts a valid platform session cookie", async () => {
    const token = await createSessionToken({ id: "operator-1", role: "admin" });
    const res = await gscStatusGet(
      new Request("http://localhost/api/gsc/status", {
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      }),
    );
    expect(res.status).toBe(200);
  });
});
