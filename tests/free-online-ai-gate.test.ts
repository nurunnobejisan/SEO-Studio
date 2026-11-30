import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CLAUDE_MODEL,
  getActiveAiProviderLabel,
  isClaudeConfigured,
  isFreeOnlineAiEnabled,
} from "@/core/claude";
import { GET as aiTrainingGet } from "@/app/api/ai-training/route";

const MANAGED_KEYS = [
  "ENABLE_FREE_ONLINE_AI",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_AI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "CUSTOM_MODEL_ENDPOINT",
  "CUSTOM_MODEL_ID",
  "CUSTOM_MODEL_API_KEY",
  "AI_MODE",
  "NODE_ENV",
] as const;

let savedEnv: Record<string, string | undefined> = {};

function setEnv(entries: Record<string, string | undefined>): void {
  for (const key of MANAGED_KEYS) {
    if (!(key in entries)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function snapshotEnv(): void {
  savedEnv = Object.fromEntries(MANAGED_KEYS.map((key) => [key, process.env[key]]));
}

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv = {};
});

describe("hosted/keyless AI gate is permanently closed", () => {
  it("isFreeOnlineAiEnabled is always false, whatever legacy env is set", () => {
    snapshotEnv();
    for (const value of [undefined, "true", "1", "yes"]) {
      setEnv({
        ENABLE_FREE_ONLINE_AI: value,
        ANTHROPIC_API_KEY: "k",
        GROQ_API_KEY: "k",
        OPENAI_API_KEY: "k",
      });
      expect(isFreeOnlineAiEnabled()).toBe(false);
    }
  });

  it("the label is always one of the three self-hosted strings", () => {
    snapshotEnv();
    setEnv({});
    expect(getActiveAiProviderLabel()).toBe(
      "AI: Own model · offline — deterministic mode",
    );

    setEnv({ AI_MODE: "deterministic" });
    expect(getActiveAiProviderLabel()).toBe("AI: Deterministic only");

    setEnv({ AI_MODE: "self", CUSTOM_MODEL_ID: "own-v1", CUSTOM_MODEL_ENDPOINT: "https://model.internal/v1/chat/completions" });
    // No /health probe is made by the label helper: offline remains honest.
    expect(getActiveAiProviderLabel()).toBe(
      "AI: Own model · offline — deterministic mode",
    );
  });

  it("drafting is always available via the deterministic path", () => {
    snapshotEnv();
    setEnv({});
    expect(isClaudeConfigured()).toBe(true);
    setEnv({
      AI_MODE: "deterministic",
      ENABLE_FREE_ONLINE_AI: "true",
      NODE_ENV: "production",
    });
    expect(isClaudeConfigured()).toBe(true);
    expect(DEFAULT_CLAUDE_MODEL).toBeTruthy();
  });
});

describe("GET /api/ai-training provider payload", () => {
  it("reports only the self-hosted label and never a hosted/free-online flag", async () => {
    snapshotEnv();
    setEnv({ ENABLE_FREE_ONLINE_AI: "true", GROQ_API_KEY: "k" });
    const res = await aiTrainingGet(new Request("http://localhost/api/ai-training"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as { provider: string; providerIsFreeOnline: boolean };
    expect(body.providerIsFreeOnline).toBe(false);
    expect(body.provider).toMatch(/^AI: /);
    expect(body.provider).not.toContain("Pollinations");
    expect(body.provider).not.toContain("Groq");
  });
});
