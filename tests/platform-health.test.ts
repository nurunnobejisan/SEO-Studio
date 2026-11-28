import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { GET as publicHealthGet } from "@/app/api/platform/health/route";
import { platformStorageKind } from "@/lib/platform/health";
import { OverviewPanel, type ConsoleData } from "@/components/PlatformPanels";

const emptyData: ConsoleData = {
  health: null,
  approvals: [],
  history: [],
  audit: null,
  connectors: [],
  credentials: [],
  schedules: [],
  events: [],
  alerts: [],
  outcomes: null,
  judgment: null,
};

describe("public platform health", () => {
  it("returns 200 with no session and no protected fields", async () => {
    const res = await publicHealthGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; version: string; storage: string; uptimeMs: number };
    expect(body.ok).toBe(true);
    expect(body.version).toBeTruthy();
    expect(["jsonl", "memory", "supabase"]).toContain(body.storage);
    expect(typeof body.uptimeMs).toBe("number");
    expect(JSON.stringify(body)).not.toMatch(/token|secret|password/i);
  });

  it("reports Vercel's /tmp fallback as ephemeral memory, never durable jsonl", () => {
    expect(platformStorageKind({ VERCEL: "1" })).toBe("memory");
    expect(platformStorageKind({ PLATFORM_STORAGE: "memory" })).toBe("memory");
    expect(platformStorageKind({})).toBe("jsonl");
    expect(
      platformStorageKind({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" }),
    ).toBe("supabase");
  });
});

describe("signed-out operator panel", () => {
  it("asks the user to sign in instead of claiming the endpoint is unreachable", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewPanel, {
        data: emptyData,
        onRefresh: () => {},
        publicHealth: null,
        signedIn: false,
        onSignIn: () => {},
      }),
    );
    expect(html).toContain("Sign in with the operator token to view runtime status");
    expect(html).toContain(">Sign in</button>");
    expect(html).not.toContain("Health endpoint unreachable");
  });

  it("shows a warning badge when the probe reports ephemeral storage", () => {
    const html = renderToStaticMarkup(
      createElement(OverviewPanel, {
        data: {
          ...emptyData,
          health: { ok: true, version: "3.1.0", uptimeMs: 1000, storage: "memory" },
        },
        onRefresh: () => {},
        signedIn: true,
      }),
    );
    expect(html).toContain("Ephemeral storage");
    expect(html).toContain("memory");
  });
});
