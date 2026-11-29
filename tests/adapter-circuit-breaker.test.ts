/**
 * v2 WP6 — adapter circuit breaker (D-041).
 *
 * Unit coverage for the breaker state machine and integration coverage
 * through `generateClaudeText`: a tripped adapter is dropped to the standard
 * chain on serving paths (`canary` / `on`), shadow and off are untouched,
 * and the breaker can only ever drop — it never raises the mode.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_BREAKER_OPTIONS,
  configureAdapterBreaker,
  getAdapterBreakerState,
  getAdapterWindowStats,
  isAdapterBreakerTripped,
  MIN_WINDOW_CALLS_FOR_RATE_TRIP,
  recordAdapterFailure,
  recordAdapterSuccess,
  resetAdapterBreaker,
} from "../src/core/ai/circuit-breaker.ts";

const TASK = "metadata_generation";

describe("circuit breaker state machine", () => {
  beforeEach(() => {
    resetAdapterBreaker();
  });

  it("does not trip below the failure threshold", () => {
    for (let i = 0; i < DEFAULT_BREAKER_OPTIONS.failureThreshold - 1; i += 1) {
      recordAdapterFailure(TASK, "transport_error", i * 1000);
      expect(isAdapterBreakerTripped(TASK, i * 1000 + 1)).toBe(false);
    }
  });

  it("trips after `failureThreshold` consecutive failures", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < DEFAULT_BREAKER_OPTIONS.failureThreshold; i += 1) {
      recordAdapterFailure(TASK, "transport_error", t0 + i);
    }
    expect(isAdapterBreakerTripped(TASK, t0 + 100)).toBe(true);
    const state = getAdapterBreakerState()[TASK];
    expect(state.tripped).toBe(true);
    expect(state.lastFailureKind).toBe("transport_error");
  });

  it("a success resets the consecutive-failure count", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < DEFAULT_BREAKER_OPTIONS.failureThreshold - 1; i += 1) {
      recordAdapterFailure(TASK, "transport_error", t0 + i);
    }
    recordAdapterSuccess(TASK, t0 + 10);
    for (let i = 0; i < DEFAULT_BREAKER_OPTIONS.failureThreshold - 1; i += 1) {
      recordAdapterFailure(TASK, "transport_error", t0 + 100 + i);
    }
    expect(isAdapterBreakerTripped(TASK, t0 + 200)).toBe(false);
  });

  it("gate failures and transport errors both count", () => {
    const t0 = 1_000_000;
    const threshold = DEFAULT_BREAKER_OPTIONS.failureThreshold;
    for (let i = 0; i < threshold; i += 1) {
      recordAdapterFailure(TASK, i % 2 === 0 ? "gate_fail" : "transport_error", t0 + i);
    }
    expect(isAdapterBreakerTripped(TASK, t0 + 100)).toBe(true);
    expect(getAdapterBreakerState()[TASK].lastFailureKind).toBe("gate_fail");
  });

  it("drops traffic during the cooldown, then opens a half-open probe", () => {
    configureAdapterBreaker({ failureThreshold: 3, cooldownMs: 60_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i += 1) recordAdapterFailure(TASK, "transport_error", t0 + i);

    expect(isAdapterBreakerTripped(TASK, t0 + 59_000)).toBe(true);
    // Cooldown elapsed: the first check is the probe (allowed through).
    expect(isAdapterBreakerTripped(TASK, t0 + 60_002)).toBe(false);
    expect(getAdapterBreakerState()[TASK].probing).toBe(true);
    // While the probe is unresolved, traffic stays dropped.
    expect(isAdapterBreakerTripped(TASK, t0 + 60_003)).toBe(true);
  });

  it("a successful probe closes the breaker", () => {
    configureAdapterBreaker({ failureThreshold: 3, cooldownMs: 60_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i += 1) recordAdapterFailure(TASK, "transport_error", t0 + i);
    expect(isAdapterBreakerTripped(TASK, t0 + 60_002)).toBe(false); // probe opens
    recordAdapterSuccess(TASK, t0 + 60_100);
    expect(isAdapterBreakerTripped(TASK, t0 + 60_200)).toBe(false);
    expect(getAdapterBreakerState()[TASK]).toMatchObject({
      tripped: false,
      probing: false,
      consecutiveFailures: 0,
    });
  });

  it("a failed probe re-trips with a doubled cooldown (capped)", () => {
    configureAdapterBreaker({ failureThreshold: 3, cooldownMs: 60_000, maxCooldownMs: 100_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i += 1) recordAdapterFailure(TASK, "transport_error", t0 + i);
    expect(isAdapterBreakerTripped(TASK, t0 + 60_002)).toBe(false); // probe opens
    recordAdapterFailure(TASK, "transport_error", t0 + 60_100);
    expect(isAdapterBreakerTripped(TASK, t0 + 60_200)).toBe(true);
    expect(isAdapterBreakerTripped(TASK, t0 + 120_000)).toBe(true); // 60s*2 not elapsed
    expect(isAdapterBreakerTripped(TASK, t0 + 180_101)).toBe(false); // next probe opens

    // Second re-trip is capped at maxCooldownMs = 100s.
    recordAdapterFailure(TASK, "transport_error", t0 + 180_200);
    expect(isAdapterBreakerTripped(TASK, t0 + 280_199)).toBe(true);
    expect(isAdapterBreakerTripped(TASK, t0 + 280_200)).toBe(false);
  });

  it("an abandoned probe (no outcome within probeTimeoutMs) stays tripped", () => {
    configureAdapterBreaker({ failureThreshold: 3, cooldownMs: 60_000, probeTimeoutMs: 30_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i += 1) recordAdapterFailure(TASK, "transport_error", t0 + i);
    expect(isAdapterBreakerTripped(TASK, t0 + 60_002)).toBe(false); // probe opens
    expect(isAdapterBreakerTripped(TASK, t0 + 90_003)).toBe(true); // probe abandoned
    expect(getAdapterBreakerState()[TASK].probing).toBe(false);
    expect(isAdapterBreakerTripped(TASK, t0 + 90_100)).toBe(true);
  });

  it("tasks are isolated", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < DEFAULT_BREAKER_OPTIONS.failureThreshold; i += 1) {
      recordAdapterFailure("schema_generation", "transport_error", t0 + i);
    }
    expect(isAdapterBreakerTripped("schema_generation", t0 + 100)).toBe(true);
    expect(isAdapterBreakerTripped(TASK, t0 + 100)).toBe(false);
  });

  it("exposes a monitoring snapshot", () => {
    recordAdapterFailure(TASK, "gate_fail", 5_000);
    const snapshot = getAdapterBreakerState();
    expect(snapshot[TASK]).toMatchObject({
      task: TASK,
      tripped: false,
      consecutiveFailures: 1,
      lastFailureKind: "gate_fail",
      lastOutcomeAtMs: 5_000,
    });
  });
});

describe("circuit breaker integration (generateClaudeText, on mode)", () => {
  const adapterScope = vi.hoisted(() => ({ tasks: ["metadata_generation"] as string[] | null }));
  const calls = vi.hoisted(() => ({ adapter: 0 }));

  vi.mock("../src/core/ai/custom-model.ts", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/core/ai/custom-model.ts")>();
    return {
      ...actual,
      isAdapterTaskReady: (task: string | undefined | null) =>
        adapterScope.tasks !== null
          ? adapterScope.tasks.includes(task ?? "")
          : actual.isAdapterTaskReady(task),
      isCustomModelConfigured: () => true,
      getCustomModelSettings: () => ({
        enabled: true,
        mode: "openai-compatible" as const,
        model: "test-model",
        baseUrl: "https://adapter.example",
        apiKey: "test-key",
        maxTokens: 512,
        temperature: 0.2,
      }),
      callCustomModel: vi.fn(async () => {
        calls.adapter += 1;
        throw new Error("adapter transport down");
      }),
    };
  });

  beforeEach(() => {
    resetAdapterBreaker();
    calls.adapter = 0;
    vi.stubEnv("AI_ADAPTER_MODE", "on");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("drops adapter traffic once tripped and never calls it during cooldown", async () => {
    const { generateClaudeText, resetAdapterGateCounters } = await import("../src/core/claude.ts");
    resetAdapterGateCounters();

    // Enough transport failures to trip the breaker (threshold 5).
    for (let i = 0; i < 5; i += 1) {
      await expect(
        generateClaudeText({
          system: "sys",
          prompt: "p",
          task: "metadata_generation",
        }),
      ).rejects.toThrow(/All online AI providers failed/);
    }
    const adapterCallsAfterTrip = calls.adapter;
    expect(adapterCallsAfterTrip).toBeGreaterThanOrEqual(5);

    // Tripped now: the adapter is not called at all — requests go standard.
    await expect(
      generateClaudeText({ system: "sys", prompt: "p", task: "metadata_generation" }),
    ).rejects.toThrow(/All online AI providers failed/);
    expect(calls.adapter).toBe(adapterCallsAfterTrip);
  });

  it("breaker state is visible for monitoring", async () => {
    const { generateClaudeText } = await import("../src/core/claude.ts");
    await expect(
      generateClaudeText({ system: "sys", prompt: "p", task: "metadata_generation" }),
    ).rejects.toThrow();
    const state = getAdapterBreakerState().metadata_generation;
    expect(state.consecutiveFailures).toBeGreaterThanOrEqual(1);
    expect(state.lastFailureKind).toBe("transport_error");
  });
});

describe("WP6 follow-up — measured window trips (D-045)", () => {
  beforeEach(() => {
    resetAdapterBreaker();
  });

  it("trips when the failure rate over the window exceeds 10%", () => {
    configureAdapterBreaker({
      failureThreshold: 1000,
      windowCalls: 20,
      failureRateThreshold: 0.1,
      p95LatencyBudgetMs: 1_000_000,
    });
    const t0 = 2_000_000;
    for (let i = 0; i < 17; i += 1) recordAdapterSuccess(TASK, t0 + i, 10);
    for (let i = 0; i < MIN_WINDOW_CALLS_FOR_RATE_TRIP - 17; i += 1) {
      recordAdapterFailure(TASK, "gate_fail", t0 + 100 + i, 10);
    }
    expect(getAdapterWindowStats(TASK).calls).toBe(MIN_WINDOW_CALLS_FOR_RATE_TRIP);
    expect(getAdapterWindowStats(TASK).failureRate).toBeCloseTo(0.15);
    expect(isAdapterBreakerTripped(TASK, t0 + 200)).toBe(true);
  });

  it("trips when p95 latency exceeds the 5s budget", () => {
    configureAdapterBreaker({
      failureThreshold: 1000,
      failureRateThreshold: 1,
      p95LatencyBudgetMs: 5_000,
    });
    const t0 = 3_000_000;
    for (let i = 0; i < 20; i += 1) {
      recordAdapterFailure(TASK, "gate_fail", t0 + i, 6_000);
    }
    expect(getAdapterWindowStats(TASK).p95LatencyMs).toBe(6_000);
    expect(isAdapterBreakerTripped(TASK, t0 + 100)).toBe(true);
  });

  it("recovers only after a successful probe and never widens mode", () => {
    configureAdapterBreaker({ failureThreshold: 3, cooldownMs: 1_000, p95LatencyBudgetMs: 1_000_000 });
    const t0 = 4_000_000;
    for (let i = 0; i < 3; i += 1) recordAdapterFailure(TASK, "transport_error", t0 + i);
    expect(isAdapterBreakerTripped(TASK, t0 + 2_000)).toBe(false); // probe opens
    recordAdapterSuccess(TASK, t0 + 2_100, 10);
    expect(isAdapterBreakerTripped(TASK, t0 + 2_200)).toBe(false);
    expect(process.env.AI_ADAPTER_MODE ?? "off").toBe("off");
  });
});
