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
}

export const DEFAULT_BREAKER_OPTIONS: Readonly<BreakerOptions> = {
  failureThreshold: 5,
  cooldownMs: 60_000,
  maxCooldownMs: 15 * 60_000,
  probeTimeoutMs: 30_000,
};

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
}

interface TaskBreaker {
  consecutiveFailures: number;
  tripped: boolean;
  probing: boolean;
  openedAtMs: number | null;
  cooldownMs: number;
  probeOpenedAtMs: number | null;
  lastFailureKind: AdapterFailureKind | null;
  lastOutcomeAtMs: number | null;
}

const breakers = new Map<string, TaskBreaker>();
let activeOptions: BreakerOptions = { ...DEFAULT_BREAKER_OPTIONS };

function breakerFor(task: string): TaskBreaker {
  let breaker = breakers.get(task);
  if (!breaker) {
    breaker = {
      consecutiveFailures: 0,
      tripped: false,
      probing: false,
      openedAtMs: null,
      cooldownMs: activeOptions.cooldownMs,
      probeOpenedAtMs: null,
      lastFailureKind: null,
      lastOutcomeAtMs: null,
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

export function recordAdapterSuccess(task: string, nowMs: number = Date.now()): void {
  const breaker = breakerFor(task);
  breaker.consecutiveFailures = 0;
  breaker.tripped = false;
  breaker.probing = false;
  breaker.probeOpenedAtMs = null;
  breaker.lastOutcomeAtMs = nowMs;
}

export function recordAdapterFailure(
  task: string,
  kind: AdapterFailureKind,
  nowMs: number = Date.now(),
): void {
  const breaker = breakerFor(task);
  breaker.lastOutcomeAtMs = nowMs;
  breaker.lastFailureKind = kind;
  breaker.consecutiveFailures += 1;

  if (breaker.probing) {
    // Half-open probe failed — re-trip with a doubled cooldown.
    breaker.tripped = true;
    breaker.probing = false;
    breaker.probeOpenedAtMs = null;
    breaker.openedAtMs = nowMs;
    breaker.cooldownMs = Math.min(breaker.cooldownMs * 2, activeOptions.maxCooldownMs);
    return;
  }

  if (breaker.consecutiveFailures >= activeOptions.failureThreshold) {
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
    Array.from(breakers.entries(), ([task, breaker]) => [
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
      },
    ]),
  );
}
