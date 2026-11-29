import { afterEach, describe, expect, it } from "vitest";
import {
  INITIAL_AI_STATUS,
  aiStatusLabel,
  deriveAiEngineStatus,
  failedAiEngineStatus,
} from "../src/components/shell/ai-status";
import { GET } from "../src/app/api/ai-training/route";

describe("shell AI engine status", () => {
  it("counts active rules from activeRulesCount for public (non-operator) sessions", () => {
    // Public responses withhold `rules`; before the fix this always showed 0.
    const status = deriveAiEngineStatus({ provider: "Gemini (x) — free tier", activeRulesCount: 7 });
    expect(status.activeRules).toBe(7);
    expect(status.state).toBe("ready");
    expect(status.loaded).toBe(true);
  });

  it("falls back to counting the rules array for older responses", () => {
    const status = deriveAiEngineStatus({
      provider: "Claude (m)",
      rules: [{ active: true }, { active: false }, { active: true }],
    });
    expect(status.activeRules).toBe(2);
  });

  it("reports not_configured instead of an indefinite checking state", () => {
    expect(deriveAiEngineStatus({ provider: "Not Configured", activeRulesCount: 0 }).state).toBe("not_configured");
    expect(deriveAiEngineStatus({}).state).toBe("not_configured");
    expect(aiStatusLabel(deriveAiEngineStatus({}))).toBe("AI: not configured");
  });

  it("settles to error on failure and keeps the last known rule count", () => {
    const ready = deriveAiEngineStatus({ provider: "Claude (m)", activeRulesCount: 5 });
    const failed = failedAiEngineStatus(ready);
    expect(failed).toMatchObject({ state: "error", loaded: true, activeRules: 5 });
    expect(aiStatusLabel(failed)).toBe("AI: offline");
    expect(failedAiEngineStatus(INITIAL_AI_STATUS)).toMatchObject({ state: "error", loaded: true, provider: "" });
  });
});

describe("GET /api/ai-training public response", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("exposes activeRulesCount but not rule text to non-operators", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const res = await GET(new Request("http://localhost/api/ai-training"));
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.authenticated).toBe(false);
    expect(json.rules).toBeUndefined();
    expect(typeof json.activeRulesCount).toBe("number");
    expect(json.activeRulesCount as number).toBeGreaterThan(0); // seed rules are active
    expect(json.activeRulesCount as number).toBeLessThanOrEqual(json.rulesCount as number);
  });
});
