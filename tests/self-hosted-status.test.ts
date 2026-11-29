import { afterEach, describe, expect, it } from "vitest";
import { getAiSourceBadge, getAiStatusLabel } from "../src/core/ai/status";
import { GET as statusGet } from "../src/app/api/ai/status/route";
import { POST as testPost } from "../src/app/api/ai/test/route";

const KEYS = ["AI_MODE", "CUSTOM_MODEL_ID", "CUSTOM_MODEL_ENDPOINT", "NODE_ENV"] as const;
const saved = { ...process.env };

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, saved);
});

describe("getAiStatusLabel contract", () => {
  it("returns exactly one of the three specified strings", () => {
    const allowed = [
      "AI: Own model (seo-studio-unified) · online",
      "AI: Own model · offline — deterministic mode",
      "AI: Deterministic only",
    ];
    for (const mode of ["self", "deterministic"] as const) {
      for (const online of [false, true]) {
        const label = getAiStatusLabel({ mode, online, modelId: "seo-studio-unified" });
        expect(allowed).toContain(label);
      }
    }
  });

  it("reads env when no snapshot is provided and defaults to offline self", () => {
    delete process.env.AI_MODE;
    delete process.env.CUSTOM_MODEL_ID;
    expect(getAiStatusLabel()).toBe("AI: Own model · offline — deterministic mode");

    process.env.AI_MODE = "deterministic";
    expect(getAiStatusLabel()).toBe("AI: Deterministic only");

    process.env.AI_MODE = "self";
    expect(getAiStatusLabel()).toBe("AI: Own model · offline — deterministic mode");
  });

  it("uses the configured model id only for the online label", () => {
    expect(
      getAiStatusLabel({ mode: "self", online: true, modelId: "own-v3" }),
    ).toBe("AI: Own model (own-v3) · online");
    expect(
      getAiStatusLabel({ mode: "self", online: false, modelId: "own-v3" }),
    ).toBe("AI: Own model · offline — deterministic mode");
  });
});

describe("source badge helper", () => {
  it("labels own model and deterministic sources only", () => {
    expect(getAiSourceBadge("own-model")).toBe("Own model");
    expect(getAiSourceBadge("deterministic")).toBe("Deterministic");
  });
});

describe("status and test endpoints stay deterministic-safe with no env", () => {
  it("status describes offline self-hosted mode and no-store caching", async () => {
    for (const key of KEYS) delete process.env[key];
    const res = await statusGet();
    const body = (await res.json()) as {
      mode: string;
      adapterMode: string;
      model: string;
      endpointHost: string | null;
      configured: boolean;
      statusLabel: string;
      sourceBadge: string;
      lastLatencyMs: number | null;
    };
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(body.mode).toBe("self");
    expect(body.adapterMode).toBe("off");
    expect(body.configured).toBe(false);
    expect(body.endpointHost).toBeNull();
    expect(body.lastLatencyMs).toBeNull();
    expect(body.statusLabel).toBe("AI: Own model · offline — deterministic mode");
    expect(body.sourceBadge).toBe("Deterministic");
    expect(body.model).toBeTruthy();
  });

  it("test runs a tiny fixed prompt and reports the deterministic source", async () => {
    for (const key of KEYS) delete process.env[key];
    const res = await testPost(
      new Request("http://localhost/api/ai/test", { method: "POST" }),
    );
    const body = (await res.json()) as {
      ok: boolean;
      source: string;
      badge: string;
      text: string;
      statusLabel: string;
      latencyMs: number;
    };
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(body.ok).toBe(true);
    expect(body.source).toBe("deterministic");
    expect(body.badge).toBe("Deterministic");
    expect(body.statusLabel).toBe("AI: Own model · offline — deterministic mode");
    expect(body.text.length).toBeLessThanOrEqual(240);
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
