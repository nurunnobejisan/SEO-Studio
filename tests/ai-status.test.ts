import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as aiTrainingGet } from "@/app/api/ai-training/route";
import { GET as versionGet } from "@/app/api/version/route";
import {
  fetchAiEngineStatus,
  resolveAiStatusFromPayload,
  type AiEngineStatus,
} from "@/components/shell/ai-status";
import {
  formatShortCommitSha,
  getAiStatusPresentation,
  SidebarStatusFooter,
} from "@/components/shell/SidebarStatusFooter";
import { SiteFooter } from "@/components/SiteFooter";

const ENV_SNAPSHOT = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ENV_SNAPSHOT);
}

describe("A1 & A5 — /api/ai-training activeRulesCount and /api/version", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("includes activeRulesCount in public GET /api/ai-training without exposing rule text", async () => {
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    const res = await aiTrainingGet(new Request("http://localhost:3000/api/ai-training"));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      authenticated: boolean;
      rulesCount: number;
      activeRulesCount: number;
      rules?: unknown;
    };
    expect(json.authenticated).toBe(false);
    expect(json.rules).toBeUndefined();
    expect(typeof json.activeRulesCount).toBe("number");
    expect(json.activeRulesCount).toBeGreaterThan(0);
    expect(json.activeRulesCount).toBeLessThanOrEqual(json.rulesCount);
  });

  it("includes matching activeRulesCount in authenticated GET /api/ai-training", async () => {
    process.env.SEO_STUDIO_API_BEARER_TOKEN = "test-operator-token-for-unit-tests-1234";
    const res = await aiTrainingGet(
      new Request("http://localhost:3000/api/ai-training", {
        headers: { authorization: "Bearer test-operator-token-for-unit-tests-1234" },
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      authenticated: boolean;
      activeRulesCount: number;
      rules: Array<{ active: boolean }>;
    };
    expect(json.authenticated).toBe(true);
    expect(json.activeRulesCount).toBe(json.rules.filter((r) => r.active).length);
  });

  it("GET /api/version returns commit, ref, and builtAt with no-store cache header", async () => {
    process.env.VERCEL_GIT_COMMIT_SHA = "abcdef1234567890";
    process.env.VERCEL_GIT_COMMIT_REF = "main";
    const res = await versionGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = (await res.json()) as { commit: string; ref: string; builtAt: string };
    expect(json.commit).toBe("abcdef1234567890");
    expect(json.ref).toBe("main");
    expect(Number.isNaN(Date.parse(json.builtAt))).toBe(false);

    delete process.env.VERCEL_GIT_COMMIT_SHA;
    delete process.env.VERCEL_GIT_COMMIT_REF;
    delete process.env.GITHUB_REF_NAME;
    const localRes = await versionGet();
    const localJson = (await localRes.json()) as { commit: string; ref: string };
    expect(localJson.commit).toBe("local");
    expect(localJson.ref).toBe("local");

    process.env.VERCEL_GIT_COMMIT_SHA = "9876543abcdef";
    const footerHtml = renderToStaticMarkup(createElement(SiteFooter));
    expect(footerHtml).toContain("9876543");
  });
});

describe("A2 — AI engine status resolution and timeout handling", () => {
  it("resolves activeRulesCount even when rules array is omitted (public visitor)", () => {
    const status = resolveAiStatusFromPayload({
      authenticated: false,
      rulesCount: 19,
      activeRulesCount: 18,
      provider: "Gemini (gemini-3.8-flash) — free tier",
      providerIsFreeOnline: false,
    });
    expect(status).toEqual({
      state: "ready",
      provider: "Gemini (gemini-3.8-flash) — free tier",
      activeRules: 18,
      providerIsFreeOnline: false,
      loaded: true,
    });
  });

  it("maps 'Not Configured' provider to state='not_configured'", () => {
    const status = resolveAiStatusFromPayload({
      provider: "Not Configured",
      activeRulesCount: 19,
      providerIsFreeOnline: false,
    });
    expect(status.state).toBe("not_configured");
    expect(status.loaded).toBe(true);
    expect(status.activeRules).toBe(19);
  });

  it("resolves to state='error' and loaded=true on non-OK response", async () => {
    const mockFetch = async () => new Response("Internal Error", { status: 500 });
    const status = await fetchAiEngineStatus(mockFetch as typeof fetch, 500);
    expect(status.state).toBe("error");
    expect(status.loaded).toBe(true);
  });

  it("resolves to state='error' and loaded=true when fetch aborts on timeout", async () => {
    const slowFetch = (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted", "AbortError"));
        });
      });

    const status = await fetchAiEngineStatus(slowFetch as typeof fetch, 25);
    expect(status.state).toBe("error");
    expect(status.loaded).toBe(true);
  });

  it("renders short labels for every AI state without indefinite Checking...", () => {
    const states: AiEngineStatus[] = [
      { state: "loading", provider: "", activeRules: 0, providerIsFreeOnline: false, loaded: false },
      {
        state: "ready",
        provider: "Groq (llama-3.3-70b)",
        activeRules: 19,
        providerIsFreeOnline: false,
        loaded: true,
      },
      {
        state: "not_configured",
        provider: "Not Configured",
        activeRules: 19,
        providerIsFreeOnline: false,
        loaded: true,
      },
      { state: "error", provider: "", activeRules: 0, providerIsFreeOnline: false, loaded: true },
    ];

    expect(getAiStatusPresentation(states[0]).label).toBe("AI: connecting");
    expect(getAiStatusPresentation(states[1]).label).toBe("AI: Groq (llama-3.3-70b)");
    expect(getAiStatusPresentation(states[2]).label).toBe("AI: not configured");
    expect(getAiStatusPresentation(states[3]).label).toBe("AI: offline (retry)");

    for (const s of states) {
      const html = renderToStaticMarkup(
        createElement(SidebarStatusFooter, {
          aiStatus: s,
          versionInfo: { commit: "1084211abcdef", builtAt: "2026-11-29T00:00:00.000Z" },
          onRetry: () => {},
        })
      );
      expect(html).not.toContain("Checking");
      expect(html).toContain(`${s.activeRules} active`);
      expect(html).toContain("1084211");
    }

    const errorHtml = renderToStaticMarkup(
      createElement(SidebarStatusFooter, {
        aiStatus: states[3],
        versionInfo: null,
        onRetry: () => {},
      })
    );
    expect(errorHtml).toContain("<button");
    expect(errorHtml).toContain("AI: offline (retry)");
    expect(formatShortCommitSha("local")).toBe("local");
    expect(formatShortCommitSha("1084211deadbeef")).toBe("1084211");
  });
});
