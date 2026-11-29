import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as featureStatusGet } from "@/app/api/feature-status/route";
import {
  evaluateAllFeatureStatuses,
  FEATURE_STATUS_REGISTRY,
  isFineTunedModelPromotedAndActive,
  type FeatureDefinition,
} from "@/config/feature-status";
import { DEFAULT_FEATURE_STATUS_BY_ID } from "@/config/feature-status-types";
import { FeatureStatusBadge } from "@/components/ui/feature-status-badge";

const ENV_SNAPSHOT = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ENV_SNAPSHOT);
}

describe("W0.1 — Feature-status registry and health-gated badges", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("never marks health-gated capabilities live in conservative default map", () => {
    expect(DEFAULT_FEATURE_STATUS_BY_ID["ai-engine"]?.effectiveStatus).not.toBe("live");
    expect(DEFAULT_FEATURE_STATUS_BY_ID["fine-tuned-adapter"]?.effectiveStatus).toBe("coming_soon");
    expect(DEFAULT_FEATURE_STATUS_BY_ID["gsc-integration"]?.effectiveStatus).toBe("beta");
    expect(DEFAULT_FEATURE_STATUS_BY_ID["outcome-attribution"]?.effectiveStatus).toBe("coming_soon");
  });

  it("gates fine-tuned adapter behind active mode AND promoted registry model", () => {
    expect(
      isFineTunedModelPromotedAndActive({
        AI_ADAPTER_MODE: "off",
        CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions",
      })
    ).toBe(false);

    // Default model_registry.json has activeModelId: null, so even AI_ADAPTER_MODE=on must remain false.
    expect(
      isFineTunedModelPromotedAndActive({
        AI_ADAPTER_MODE: "on",
        CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions",
      })
    ).toBe(false);

    // Promoted model + active mode + valid public endpoint => true.
    expect(
      isFineTunedModelPromotedAndActive(
        {
          AI_ADAPTER_MODE: "on",
          CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions",
        },
        {
          activeModelId: "seo-qwen-v2",
          models: [{ modelId: "seo-qwen-v2", status: "ready" }],
        }
      )
    ).toBe(true);
  });

  it("downgrades declared live features when healthCheck returns false or throws", async () => {
    const customRegistry: FeatureDefinition[] = [
      {
        id: "demo-failing",
        label: "Demo Failing",
        description: "Test failing check",
        status: "live",
        fallbackStatus: "beta",
        healthCheck: async () => false,
      },
      {
        id: "demo-throwing",
        label: "Demo Throwing",
        description: "Test throwing check",
        status: "live",
        fallbackStatus: "coming_soon",
        healthCheck: async () => {
          throw new Error("unreachable");
        },
      },
      {
        id: "demo-passing",
        label: "Demo Passing",
        description: "Test passing check",
        status: "live",
        fallbackStatus: "beta",
        healthCheck: async () => true,
      },
    ];

    const evaluated = await evaluateAllFeatureStatuses(customRegistry);
    expect(evaluated.find((f) => f.id === "demo-failing")?.effectiveStatus).toBe("beta");
    expect(evaluated.find((f) => f.id === "demo-throwing")?.effectiveStatus).toBe("coming_soon");
    expect(evaluated.find((f) => f.id === "demo-passing")?.effectiveStatus).toBe("live");
  });

  it("GET /api/feature-status evaluates live env health and disables AI/SFT when unconfigured", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_AI_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.ENABLE_FREE_ONLINE_AI;
    delete process.env.AI_ADAPTER_MODE;

    const res = await featureStatusGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = (await res.json()) as {
      features: Array<{ id: string }>;
      byId: Record<string, { effectiveStatus: string }>;
    };
    expect(json.features.length).toBe(FEATURE_STATUS_REGISTRY.length);
    expect(json.byId["ai-engine"]?.effectiveStatus).toBe("beta");
    expect(json.byId["fine-tuned-adapter"]?.effectiveStatus).toBe("coming_soon");
    expect(json.byId["free-seo-tools"]?.effectiveStatus).toBe("live");
  });

  it("renders FeatureStatusBadge labels from effective status", () => {
    const htmlComingSoon = renderToStaticMarkup(
      createElement(FeatureStatusBadge, { featureId: "fine-tuned-adapter" })
    );
    expect(htmlComingSoon).toContain("Coming soon");

    const htmlLive = renderToStaticMarkup(
      createElement(FeatureStatusBadge, {
        featureId: "ai-engine",
        overrideStatus: "live",
      })
    );
    expect(htmlLive).toContain("Live");
  });
});
