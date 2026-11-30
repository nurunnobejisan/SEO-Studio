import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  allowlistedFetch,
  assertEgressAllowed,
  assertOutboundHostAllowed,
  configuredEgressHosts,
  EgressBlockedError,
  isDevLoopbackUrlAllowed,
  isForbiddenEgressHost,
  registerEgressTarget,
  safeFetch,
} from "../src/lib/security/egress";

const KNOWN_THIRD_PARTY_HOSTS = [
  "https://api.openai.com/v1/responses",
  "https://api.anthropic.com/v1/messages",
  "https://api.groq.com/openai/v1/chat/completions",
  "https://openrouter.ai/api/v1/chat/completions",
  "https://generativelanguage.googleapis.com/v1beta/models/x:generateContent",
  "https://api.perplexity.ai/chat/completions",
  "https://api.semrush.com/?key=x",
  "https://api.visibilitysuite.ai/api/v1/onboarding/prompts/batch",
  "https://text.pollinations.ai/openai",
];

const SELF_HOSTED = {
  CUSTOM_MODEL_ENDPOINT: "https://models.internal.example.com/v1/chat/completions",
  EMBEDDINGS_ENDPOINT: "https://embeddings.internal.example.com/embed",
};

describe("outbound host allowlist", () => {
  it("allows only configured self-hosted endpoints and registered target sites", () => {
    expect(configuredEgressHosts(SELF_HOSTED).sort()).toEqual([
      "embeddings.internal.example.com",
      "models.internal.example.com",
    ]);
    expect(
      assertOutboundHostAllowed(SELF_HOSTED.CUSTOM_MODEL_ENDPOINT!, { env: SELF_HOSTED }).hostname,
    ).toBe("models.internal.example.com");
    expect(
      assertOutboundHostAllowed(SELF_HOSTED.EMBEDDINGS_ENDPOINT!, { env: SELF_HOSTED }).hostname,
    ).toBe("embeddings.internal.example.com");

    registerEgressTarget("https://audited-site.example.com/page");
    expect(
      assertOutboundHostAllowed("https://audited-site.example.com/robots.txt", { env: {} }).hostname,
    ).toBe("audited-site.example.com");
  });

  it("throws EgressBlockedError for every known LLM/SEO API host", () => {
    for (const url of KNOWN_THIRD_PARTY_HOSTS) {
      expect(() => assertOutboundHostAllowed(url, { env: SELF_HOSTED })).toThrow(EgressBlockedError);
    }
  });

  it("allowlistedFetch blocks a hosted URL before any network call", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    try {
      await expect(
        allowlistedFetch("https://api.openai.com/v1/chat/completions", {}, { env: SELF_HOSTED }),
      ).rejects.toBeInstanceOf(EgressBlockedError);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("never allowlists a hosted API injected through an operator env var", () => {
    const injected = { CUSTOM_MODEL_ENDPOINT: "https://api.openai.com/v1/chat/completions" };
    expect(configuredEgressHosts(injected)).toEqual([]);
    expect(() =>
      assertOutboundHostAllowed(injected.CUSTOM_MODEL_ENDPOINT!, { env: injected }),
    ).toThrow(EgressBlockedError);
    expect(isForbiddenEgressHost("api.openai.com")).toBe(true);
    expect(isForbiddenEgressHost("sub.api.anthropic.com")).toBe(true);
    for (const googleHost of [
      "generativelanguage.googleapis.com",
      "www.googleapis.com",
      "oauth2.googleapis.com",
    ]) {
      expect(isForbiddenEgressHost(googleHost), googleHost).toBe(true);
      expect(() =>
        assertOutboundHostAllowed(`https://${googleHost}/v1/x`, { env: injected }),
      ).toThrow(EgressBlockedError);
    }
    expect(isForbiddenEgressHost("www.google.com")).toBe(false); // editorial site stays auditable
    expect(isForbiddenEgressHost("openai.com")).toBe(false); // editorial site stays auditable
  });

  it("refuses to register a hosted API as an audited target", () => {
    expect(() => registerEgressTarget("https://api.semrush.com/?key=secret")).toThrow(
      EgressBlockedError,
    );
  });

  it("rejects credentials embedded in an outbound URL", () => {
    expect(() =>
      assertOutboundHostAllowed(
        "https://user:pass@models.internal.example.com/v1/chat/completions",
        { env: SELF_HOSTED },
      ),
    ).toThrow(EgressBlockedError);
  });

  it("blocks a redirect from an audited site to a hosted API before the next fetch", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: "https://api.openai.com/v1/chat/completions" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const target = await assertEgressAllowed("https://audited-redirect.example.com/page", {
        env: {},
      });
      await expect(safeFetch(target)).rejects.toBeInstanceOf(EgressBlockedError);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("honours the dev-only exact-loopback allowance, never in production", () => {
    const dev = "http://127.0.0.1:8000/v1/chat/completions";
    expect(isDevLoopbackUrlAllowed(dev, dev, { NODE_ENV: "test", CUSTOM_MODEL_ENDPOINT: dev })).toBe(true);
    expect(isDevLoopbackUrlAllowed(dev, dev, { NODE_ENV: "production", CUSTOM_MODEL_ENDPOINT: dev })).toBe(false);
    expect(
      isDevLoopbackUrlAllowed("http://127.0.0.1:9000/other", dev, {
        NODE_ENV: "test",
        CUSTOM_MODEL_ENDPOINT: dev,
      }),
    ).toBe(false);
  });
});

describe("static guard: no hosted request path in self-hosted modules", () => {
  const MODULES = [
    "src/core/ai/models.ts",
    "src/core/ai/custom-model.ts",
    "src/core/ai/adapter-mode.ts",
    "src/core/ai/status.ts",
    "src/core/claude.ts",
    "ai/router.ts",
    "ai/rag/embedder.ts",
    "src/core/visibility/adapters.ts",
    "src/core/open-seo/ai-visibility.ts",
    "src/app/api/visibility/route.ts",
    "src/app/api/semrush-pull/route.ts",
    "src/app/api/visibility-suite/route.ts",
    "src/app/api/ai/status/route.ts",
    "src/app/api/ai/test/route.ts",
    "chrome-extension/src/engine/custom-model-client.ts",
  ];

  it("contains no hardcoded hosted LLM/SEO API host", () => {
    const forbidden = [
      "api.openai.com",
      "api.anthropic.com",
      "api.groq.com",
      "openrouter.ai",
      "generativelanguage.googleapis.com",
      "api.perplexity.ai",
      "api.semrush.com",
      "api.visibilitysuite.ai",
      "text.pollinations.ai",
    ];
    for (const file of MODULES) {
      const source = readFileSync(path.resolve(process.cwd(), file), "utf8");
      for (const host of forbidden) {
        expect(source.includes(host), `${file} must not reference ${host}`).toBe(false);
      }
    }
  });
});
