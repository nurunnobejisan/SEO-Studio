import { describe, expect, it } from "vitest";
import {
  DEFAULT_OWN_MODEL_ID,
  getAiMode,
  isDeterministicOnly,
  isFreeProvider,
  modelFor,
  resolveProviderModels,
  selfHostedProviderOrder,
} from "../src/core/ai/models";

describe("resolveProviderModels (self-hosted only)", () => {
  it("lists exactly own-model then deterministic, both free", () => {
    const providers = resolveProviderModels({} as NodeJS.ProcessEnv);
    expect(providers.map((p) => p.id)).toEqual(["custom-model", "deterministic"]);
    expect(providers.every((p) => p.free)).toBe(true);
    expect(providers[0]!.requires).toEqual(["CUSTOM_MODEL_ENDPOINT"]);
    expect(providers[1]!.requires).toEqual([]);
  });

  it("honours CUSTOM_MODEL_ID without a code change", () => {
    const providers = resolveProviderModels({
      CUSTOM_MODEL_ID: "own-model-v2",
    } as unknown as NodeJS.ProcessEnv);
    expect(providers.find((p) => p.id === "custom-model")!.model).toBe("own-model-v2");
  });

  it("never exposes a hosted provider id or key", () => {
    const providers = resolveProviderModels({
      ANTHROPIC_API_KEY: "secret",
      OPENAI_API_KEY: "secret",
      GEMINI_API_KEY: "secret",
      GROQ_API_KEY: "secret",
      OPENROUTER_API_KEY: "secret",
      ENABLE_FREE_ONLINE_AI: "true",
    } as unknown as NodeJS.ProcessEnv);
    const ids = providers.map((p) => p.id);
    expect(ids).not.toContain("anthropic");
    expect(ids).not.toContain("gemini");
    expect(ids).not.toContain("groq");
    expect(ids).not.toContain("openrouter");
    expect(ids).not.toContain("pollinations");
    expect(JSON.stringify(providers)).not.toContain("secret");
  });
});

describe("AI_MODE", () => {
  it("defaults to self and only the literal trimmed `deterministic` disables the model", () => {
    expect(getAiMode({} as NodeJS.ProcessEnv)).toBe("self");
    expect(getAiMode({ AI_MODE: "  DETERMINISTIC  " } as unknown as NodeJS.ProcessEnv)).toBe(
      "deterministic",
    );
    expect(getAiMode({ AI_MODE: "DET  ErMINISTIC  " } as unknown as NodeJS.ProcessEnv)).toBe("self");
    expect(getAiMode({ AI_MODE: "pollinations" } as unknown as NodeJS.ProcessEnv)).toBe("self");
  });

  it("removes the own model entirely in deterministic mode", () => {
    const env = { AI_MODE: "deterministic" } as unknown as NodeJS.ProcessEnv;
    expect(isDeterministicOnly(env)).toBe(true);
    expect(resolveProviderModels(env).map((p) => p.id)).toEqual(["deterministic"]);
    expect(selfHostedProviderOrder(env)).toEqual(["deterministic"]);
  });
});

describe("free-first helpers", () => {
  it("returns only self-hosted ids in self-mode order", () => {
    expect(selfHostedProviderOrder({} as NodeJS.ProcessEnv)).toEqual([
      "custom-model",
      "deterministic",
    ]);
  });

  it("reports freeness and resolves a single model id", () => {
    expect(isFreeProvider("custom-model")).toBe(true);
    expect(isFreeProvider("deterministic")).toBe(true);
    expect(isFreeProvider("anthropic")).toBe(false);
    expect(isFreeProvider("pollinations")).toBe(false);
    expect(modelFor("custom-model", {} as NodeJS.ProcessEnv)).toBe(DEFAULT_OWN_MODEL_ID);
    expect(modelFor("anthropic", {} as NodeJS.ProcessEnv)).toBe("");
  });
});
