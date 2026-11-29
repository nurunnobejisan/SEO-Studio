/**
 * WS1 PR 1b — serverless-safe operator tick.
 *
 * One signed HTTP call drains at most `limit` due schedules. Every schedule is
 * claimed through the atomic `operator_acquire_lease` RPC before work starts,
 * and the `operator_runs` row is advanced through a resumable stage machine so
 * a timeout leaves an inspectable cursor for the next call. No `setInterval`,
 * no unawaited writes.
 *
 * The pipeline itself is injected (`processJob`) so lease/scheduling concerns
 * stay separate from pipeline wiring (PR 1c) and are trivially testable.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import type { HealingRunResult, ScanJob } from "./types.ts";
import { matchesCron } from "./scheduler.ts";
import type { OperatorRow, OperatorSupabaseClient } from "./supabase-adapters.ts";

const DEFAULT_LIMIT = 10;
const DEFAULT_LEASE_MS = 120_000;
const DEFAULT_BUDGET_MS = 55_000;

/** Timing-safe comparison for the shared CRON_SECRET bearer token. */
export function cronTokenMatches(provided: string | null, secret: string): boolean {
  if (!secret || !provided) return false;
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(secret, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Extract a `Bearer` token from an Authorization header, if present. */
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

/* --------------------------------------------------------------- store --- */

/** Structural client extended with the system-only lease RPC. */
export interface TickSupabaseClient extends OperatorSupabaseClient {
  rpc(name: string, params: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

export interface TickScope {
  tenantId: string;
  propertyId: string;
  targetUrl: string;
}

export interface TickScheduleRow {
  id: string;
  tenant_id: string;
  property_id: string;
  target_url: string;
  cron: string;
  enabled: boolean;
  last_run_at: string | null;
  lease_owner: string | null;
  lease_until: string | null;
  autopilot_policy: { enabled: boolean; maxRisk: "low" | "medium" | "high" };
}

export interface AcquireTickLeaseInput {
  scope: TickScope;
  scheduleId: string;
  batchId: string;
  owner: string;
  until: string;
}

/**
 * The only cross-tenant surface in the operator loop, reserved for the signed
 * cron path. Every write still carries both ids explicitly on top of RLS.
 */
export interface TickStore {
  dueSchedules(at: Date, limit: number): Promise<TickScheduleRow[]>;
  acquireLease(input: AcquireTickLeaseInput): Promise<string | null>;
  releaseLease(scope: TickScope, scheduleId: string, owner: string): Promise<void>;
  updateRun(scope: TickScope, runId: string, patch: OperatorRow): Promise<void>;
  updateSchedule(scope: TickScope, scheduleId: string, patch: OperatorRow): Promise<void>;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function createSupabaseTickStore(client: TickSupabaseClient): TickStore {
  return {
    async dueSchedules(_at, limit) {
      const { data, error } = await client
        .from("operator_schedules")
        .select("*")
        .eq("enabled", true)
        .order("created_at", { ascending: false })
        .limit(Math.max(1, Math.min(100, limit)));
      if (error) throw new Error(`operator due schedules failed: ${errorText(error)}`);
      return (data ?? []) as unknown as TickScheduleRow[];
    },

    async acquireLease(input) {
      const { data, error } = await client.rpc("operator_acquire_lease", {
        p_tenant: input.scope.tenantId,
        p_property: input.scope.propertyId,
        p_schedule: input.scheduleId,
        p_batch: input.batchId,
        p_owner: input.owner,
        p_until: input.until,
      });
      if (error) throw new Error(`operator_acquire_lease failed: ${errorText(error)}`);
      return typeof data === "string" ? data : null;
    },

    async releaseLease(scope, scheduleId, owner) {
      const { error } = await client
        .from("operator_schedules")
        .update({ lease_owner: null, lease_until: null })
        .eq("id", scheduleId)
        .eq("tenant_id", scope.tenantId)
        .eq("property_id", scope.propertyId)
        .eq("lease_owner", owner);
      if (error) throw new Error(`operator release lease failed: ${errorText(error)}`);
    },

    async updateRun(scope, runId, patch) {
      const { error } = await client
        .from("operator_runs")
        .update(patch)
        .eq("id", runId)
        .eq("tenant_id", scope.tenantId)
        .eq("property_id", scope.propertyId);
      if (error) throw new Error(`operator run update failed: ${errorText(error)}`);
    },

    async updateSchedule(scope, scheduleId, patch) {
      const { error } = await client
        .from("operator_schedules")
        .update(patch)
        .eq("id", scheduleId)
        .eq("tenant_id", scope.tenantId)
        .eq("property_id", scope.propertyId);
      if (error) throw new Error(`operator schedule update failed: ${errorText(error)}`);
    },
  };
}

/* ----------------------------------------------------------------- tick --- */

export interface OperatorJobContext {
  scope: TickScope;
  runId: string;
  schedule: TickScheduleRow;
  batchId: string;
}

/** Runs the healing pipeline for one claimed job. Injected by the runtime. */
export type OperatorJobProcessor = (
  job: ScanJob,
  context: OperatorJobContext,
) => Promise<HealingRunResult>;

export interface OperatorTickDependencies {
  store: TickStore;
  processJob: OperatorJobProcessor;
  /** Wall clock for cron matching and lease timestamps. */
  now?: () => Date;
  /** Monotonic clock for the time budget (fakeable in tests). */
  monotonicNow?: () => number;
}

export interface OperatorTickOptions {
  /** Shared batch id. Defaults to the UTC minute bucket. */
  batchId?: string;
  /** Maximum schedules to claim in one tick. Default 10. */
  limit?: number;
  /** Lease duration in ms. Default 120_000. */
  leaseDurationMs?: number;
  /** Stop claiming new work once this budget is spent. Default 55_000. */
  timeBudgetMs?: number;
  /** Lease owner id. Defaults to a random per-tick value. */
  owner?: string;
}

export interface OperatorTickRun {
  runId: string;
  scheduleId: string;
  tenantId: string;
  propertyId: string;
  status: "completed" | "failed";
  resultStatus?: HealingRunResult["status"];
  error?: string;
}

export interface OperatorTickSummary {
  batchId: string;
  due: number;
  claimed: number;
  completed: number;
  failed: number;
  skipped: number;
  budgetExceeded: boolean;
  durationMs: number;
  runs: OperatorTickRun[];
}

function ranThisMinute(lastRunAt: string | null | undefined, now: Date): boolean {
  if (!lastRunAt) return false;
  const last = new Date(lastRunAt).getTime();
  if (!Number.isFinite(last)) return false;
  return Math.floor(last / 60_000) === Math.floor(now.getTime() / 60_000);
}

function toScope(schedule: TickScheduleRow): TickScope {
  return {
    tenantId: schedule.tenant_id,
    propertyId: schedule.property_id,
    targetUrl: schedule.target_url,
  };
}

function terminalStatus(result: HealingRunResult): "completed" | "failed" {
  return result.status === "failed" || result.status === "rolled_back" || result.status === "rejected"
    ? "failed"
    : "completed";
}

/**
 * Claim and process due schedules. Overlapping ticks sharing `batchId` derive
 * the same per-schedule batch key, so the DB unique constraint yields one run.
 */
export async function runOperatorTick(
  deps: OperatorTickDependencies,
  options: OperatorTickOptions = {},
): Promise<OperatorTickSummary> {
  const { store } = deps;
  const wallClock = deps.now ?? (() => new Date());
  const monotonic = deps.monotonicNow ?? (() => Date.now());
  const now = wallClock();
  const started = monotonic();
  const limit = Math.max(1, Math.min(100, options.limit ?? DEFAULT_LIMIT));
  const leaseMs = Math.max(1000, options.leaseDurationMs ?? DEFAULT_LEASE_MS);
  const budgetMs = Math.max(1, options.timeBudgetMs ?? DEFAULT_BUDGET_MS);
  const batchId = options.batchId ?? now.toISOString().slice(0, 16);
  const owner = options.owner ?? `tick_${batchId}_${Math.random().toString(36).slice(2, 10)}`;
  const leaseUntil = new Date(now.getTime() + leaseMs).toISOString();

  const due = await store.dueSchedules(now, limit);
  const summary: OperatorTickSummary = {
    batchId,
    due: due.length,
    claimed: 0,
    completed: 0,
    failed: 0,
    skipped: 0,
    budgetExceeded: false,
    durationMs: 0,
    runs: [],
  };

  for (const schedule of due) {
    if (monotonic() - started >= budgetMs) {
      summary.budgetExceeded = true;
      break;
    }
    if (!schedule.enabled || !matchesCron(schedule.cron, now) || ranThisMinute(schedule.last_run_at, now)) {
      summary.skipped += 1;
      continue;
    }

    const scope = toScope(schedule);
    // Include the schedule id so two schedules on one property in the same
    // minute do not collide on the (tenant, property, batch) unique key.
    const derivedBatch = `${batchId}:${schedule.id}`;
    const runId = await store.acquireLease({
      scope,
      scheduleId: schedule.id,
      batchId: derivedBatch,
      owner,
      until: leaseUntil,
    });
    if (!runId) {
      summary.skipped += 1;
      continue;
    }
    summary.claimed += 1;

    try {
      await store.updateRun(scope, runId, {
        status: "scanning",
        stage: "scan",
        cursor: { batchId: derivedBatch },
        started_at: now.toISOString(),
      });
      await store.updateRun(scope, runId, { status: "triaging", stage: "triage" });

      const job: ScanJob = {
        id: runId,
        scheduleId: schedule.id,
        targetUrl: schedule.target_url,
        trigger: "cron",
        dueAt: now.toISOString(),
      };
      const result = await deps.processJob(job, { scope, runId, schedule, batchId: derivedBatch });

      await store.updateRun(scope, runId, {
        status: result.status === "deployed" ? "deploying" : "drafting",
        stage: result.status === "deployed" ? "deploy" : "draft",
      });
      await store.updateRun(scope, runId, { status: "verifying", stage: "verify" });

      const terminal = terminalStatus(result);
      await store.updateRun(scope, runId, {
        status: terminal === "completed" ? "completed" : "failed",
        stage: "done",
        cursor: {
          batchId: derivedBatch,
          resultStatus: result.status,
          patchId: result.patchId,
          snapshotId: result.snapshotId,
        },
        finished_at: wallClock().toISOString(),
        error: terminal === "failed" ? `healing run ${result.status}` : null,
      });
      await store.updateSchedule(scope, schedule.id, { last_run_at: now.toISOString() });

      summary.completed += 1;
      summary.runs.push({
        runId,
        scheduleId: schedule.id,
        tenantId: scope.tenantId,
        propertyId: scope.propertyId,
        status: "completed",
        resultStatus: result.status,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await store.updateRun(scope, runId, {
        status: "failed",
        stage: "error",
        error: message,
        finished_at: wallClock().toISOString(),
      });
      // last_run_at stays unset so the schedule remains due for retry, but the
      // derived batch key prevents a duplicate run for this minute.
      summary.failed += 1;
      summary.runs.push({
        runId,
        scheduleId: schedule.id,
        tenantId: scope.tenantId,
        propertyId: scope.propertyId,
        status: "failed",
        error: message,
      });
    } finally {
      await store.releaseLease(scope, schedule.id, owner);
    }
  }

  summary.durationMs = monotonic() - started;
  return summary;
}
