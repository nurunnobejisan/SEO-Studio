/**
 * Adapter circuit breaker (v2 WP6, D-041).
 *
 * Protects serving traffic (`canary` / `on`) from a failing tuned adapter by
 * dropping requests to the standard provider chain. The breaker can only
 * *drop* — it never raises the rollout mode (`AI_ADAPTER_MODE` stays the
 * sole, human-controlled lever for widening adapter traffic) and it never
 * touches `shadow` (shadow already serves only the standard output) or `off`.
 *
 * Semantics (deterministic, injectable clock for tests):
 * - a *failure* is a transport error or a gate-failed adapter output;
 *   any success resets the consecutive-failure count;
 * - after `failureThreshold` consecutive failures the breaker trips for
 *   `cooldownMs`;
 * - v2 WP6 follow-up (D-045): the breaker also trips when the failure rate
 *   over the last `windowCalls` outcomes exceeds `failureRateThreshold`
 *   (default 10% / 200 calls) or p95 latency exceeds `p95LatencyBudgetMs`
 *   (default 5 s). It can only drop traffic — never widen scope or mode;
 * - after the cooldown the next check is a half-open probe: exactly one
 *   adapter request is allowed through; success closes the breaker, failure
 *   re-trips it with the cooldown doubled (capped at `maxCooldownMs`);
 * - if a probe is opened but no outcome is recorded within `probeTimeoutMs`,
 *   the probe is abandoned and the breaker stays tripped for the remaining
 *   cooldown.
 */

export interface BreakerOptions {
  failureThreshold: number;
  cooldownMs: number;
  maxCooldownMs: number;
  probeTimeoutMs: number;
  windowCalls: number;
  failureRateThreshold: number;
  p95LatencyBudgetMs: number;
}

export const DEFAULT_BREAKER_OPTIONS: Readonly<BreakerOptions> = {
  failureThreshold: 5,
  cooldownMs: 60_000,
  maxCooldownMs: 15 * 60_000,
  probeTimeoutMs: 30_000,
  windowCalls: 200,
  failureRateThreshold: 0.1,
  p95LatencyBudgetMs: 5_000,
};

/** p95 over fewer samples than this is noise, not a latency budget breach. */
export const MIN_LATENCY_SAMPLES_FOR_P95 = 20;
/** Rate over a very small sample is noise; the consecutive rule covers it. */
export const MIN_WINDOW_CALLS_FOR_RATE_TRIP = 20;

export type AdapterFailureKind = "transport_error" | "gate_fail";

export interface BreakerState {
  task: string;
  tripped: boolean;
  probing: boolean;
  openedAtMs: number | null;
  cooldownMs: number;
  consecutiveFailures: number;
  lastFailureKind: AdapterFailureKind | null;
  lastOutcomeAtMs: number | null;
  /** Outcomes in the rolling window that produced failureRate/p95. */
  calls: number;
  failureRate: number;
  p95LatencyMs: number | null;
}

interface TaskBreaker {
  taskName: string;
  consecutiveFailures: number;
  tripped: boolean;
  probing: boolean;
  openedAtMs: number | null;
  cooldownMs: number;
  probeOpenedAtMs: number | null;
  lastFailureKind: AdapterFailureKind | null;
  lastOutcomeAtMs: number | null;
  outcomes: Array<{ atMs: number; ok: boolean; latencyMs?: number }>;
}

const breakers = new Map<string, TaskBreaker>();
let activeOptions: BreakerOptions = { ...DEFAULT_BREAKER_OPTIONS };

function breakerFor(task: string): TaskBreaker {
  let breaker = breakers.get(task);
  if (!breaker) {
    breaker = {
      taskName: task,
      consecutiveFailures: 0,
      tripped: false,
      probing: false,
      openedAtMs: null,
      cooldownMs: activeOptions.cooldownMs,
      probeOpenedAtMs: null,
      lastFailureKind: null,
      lastOutcomeAtMs: null,
      outcomes: [],
    };
    breakers.set(task, breaker);
  }
  return breaker;
}

/** Configure thresholds (used by tests; production uses the defaults). */
export function configureAdapterBreaker(overrides: Partial<BreakerOptions>): void {
  activeOptions = { ...DEFAULT_BREAKER_OPTIONS, ...overrides };
}

export function resetAdapterBreaker(): void {
  breakers.clear();
  activeOptions = { ...DEFAULT_BREAKER_OPTIONS };
}

function percentile95(values: number[]): number | null {
  if (values.length < MIN_LATENCY_SAMPLES_FOR_P95) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)] ?? null;
}

/** Rolling-window health used by both the trip rule and monitoring. */
export function getAdapterWindowStats(task: string): {
  calls: number;
  failureRate: number;
  p95LatencyMs: number | null;
} {
  const breaker = breakerFor(task);
  const calls = breaker.outcomes.length;
  const failures = breaker.outcomes.filter((o) => !o.ok).length;
  const latencies = breaker.outcomes
    .map((o) => o.latencyMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return {
    calls,
    failureRate: calls ? failures / calls : 0,
    p95LatencyMs: percentile95(latencies),
  };
}

function shouldTripWindow(breaker: TaskBreaker): boolean {
  const stats = getAdapterWindowStats(breaker.taskName);
  return (
    stats.calls >= MIN_WINDOW_CALLS_FOR_RATE_TRIP &&
    (stats.failureRate > activeOptions.failureRateThreshold ||
      (stats.p95LatencyMs !== null && stats.p95LatencyMs > activeOptions.p95LatencyBudgetMs))
  );
}

export function recordAdapterSuccess(
  task: string,
  nowMs: number = Date.now(),
  latencyMs?: number,
): void {
  const breaker = breakerFor(task);
  const wasRecovering = breaker.tripped || breaker.probing;
  breaker.consecutiveFailures = 0;
  breaker.tripped = false;
  breaker.probing = false;
  breaker.probeOpenedAtMs = null;
  breaker.lastOutcomeAtMs = nowMs;
  // A successful probe starts a fresh window: recovery is measured, not
  // granted by a timer alone (D-045). Ordinary successes stay in the rolling
  // window so a 10%/200-call failure rate can actually be observed.
  if (wasRecovering) {
    breaker.outcomes = [];
  }
  breaker.outcomes.push({
    atMs: nowMs,
    ok: true,
    ...(typeof latencyMs === "number" && Number.isFinite(latencyMs) ? { latencyMs } : {}),
  });
  if (breaker.outcomes.length > activeOptions.windowCalls) {
    breaker.outcomes = breaker.outcomes.slice(-activeOptions.windowCalls);
  }
}

export function recordAdapterFailure(
  task: string,
  kind: AdapterFailureKind,
  nowMs: number = Date.now(),
  latencyMs?: number,
): void {
  const breaker = breakerFor(task);
  breaker.lastOutcomeAtMs = nowMs;
  breaker.lastFailureKind = kind;
  breaker.consecutiveFailures += 1;
  breaker.outcomes.push({
    atMs: nowMs,
    ok: false,
    ...(typeof latencyMs === "number" && Number.isFinite(latencyMs) ? { latencyMs } : {}),
  });
  if (breaker.outcomes.length > activeOptions.windowCalls) {
    breaker.outcomes = breaker.outcomes.slice(-activeOptions.windowCalls);
  }

  if (breaker.probing) {
    // Half-open probe failed — re-trip with a doubled cooldown.
    breaker.tripped = true;
    breaker.probing = false;
    breaker.probeOpenedAtMs = null;
    breaker.openedAtMs = nowMs;
    breaker.cooldownMs = Math.min(breaker.cooldownMs * 2, activeOptions.maxCooldownMs);
    return;
  }

  if (
    breaker.consecutiveFailures >= activeOptions.failureThreshold ||
    shouldTripWindow(breaker)
  ) {
    breaker.tripped = true;
    breaker.probing = false;
    breaker.probeOpenedAtMs = null;
    breaker.openedAtMs = nowMs;
    breaker.cooldownMs = activeOptions.cooldownMs;
  }
}

/**
 * Returns `true` when adapter traffic for `task` must be dropped to the
 * standard chain. The first check after the cooldown has elapsed *opens the
 * half-open probe* (returns `false`, one request may go through) and every
 * subsequent check while the probe is unresolved returns `true` until
 * `recordAdapterSuccess` / `recordAdapterFailure` resolves it.
 */
export function isAdapterBreakerTripped(task: string, nowMs: number = Date.now()): boolean {
  const breaker = breakerFor(task);
  if (!breaker.tripped) return false;

  if (breaker.probing) {
    if (breaker.probeOpenedAtMs !== null && nowMs - breaker.probeOpenedAtMs > activeOptions.probeTimeoutMs) {
      // Probe abandoned without an outcome — stay tripped for the remaining
      // cooldown and allow a fresh probe after it.
      breaker.probing = false;
      breaker.probeOpenedAtMs = null;
      breaker.openedAtMs = nowMs;
      return true;
    }
    return true;
  }

  if (breaker.openedAtMs !== null && nowMs - breaker.openedAtMs < breaker.cooldownMs) {
    return true;
  }

  // Cooldown elapsed: open the half-open probe.
  breaker.probing = true;
  breaker.probeOpenedAtMs = nowMs;
  return false;
}

/** Snapshot of the breaker state for monitoring surfaces. */
export function getAdapterBreakerState(): Record<string, BreakerState> {
  return Object.fromEntries(
    Array.from(breakers.entries(), ([task, breaker]): [string, BreakerState] => {
      const stats = getAdapterWindowStats(task);
      return [
        task,
        {
          task,
          tripped: breaker.tripped,
          probing: breaker.probing,
          openedAtMs: breaker.openedAtMs,
          cooldownMs: breaker.cooldownMs,
          consecutiveFailures: breaker.consecutiveFailures,
          lastFailureKind: breaker.lastFailureKind,
          lastOutcomeAtMs: breaker.lastOutcomeAtMs,
          calls: stats.calls,
          failureRate: stats.failureRate,
          p95LatencyMs: stats.p95LatencyMs,
        },
      ];
    }),
  );
}
