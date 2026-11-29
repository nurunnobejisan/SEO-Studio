/**
 * WS1 PR 1b — serverless-safe operator tick.
 *
 * One signed HTTP call drains at most `limit` due schedules. Every schedule is
 * claimed through an atomic, idempotent DB lease before any work starts, and the
 * run row is advanced through its stage machine so a later tick can see exactly
 * where a crashed run stopped. No `setInterval`, no unawaited writes: all
 * adapter writes are flushed before the function returns.
 *
 * The pipeline itself is injected (`processJob`) so scheduling/lease concerns
 * (this PR) stay separate from pipeline wiring (PR 1c) and are trivially testable.
 */

import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { AuditReport } from "../../../rules/types.ts";
import type { CmsConnector } from "../../../cms/types.ts";
import type { HealingRunResult, ScanJob } from "../../../healing/types.ts";
import { matchesCron } from "../../../healing/scheduler.ts";
import type { OperatorStore } from "./store.ts";
import type { OperatorScheduleRow, OperatorRunStatus, TenantScope } from "./types.ts";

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

export interface OperatorJobContext {
  scope: TenantScope;
  runId: string;
  schedule: OperatorScheduleRow;
  batchId: string;
}

/** Runs the full healing pipeline for one claimed job. Injected by the runtime. */
export type OperatorJobProcessor = (
  job: ScanJob,
  context: OperatorJobContext,
) => Promise<HealingRunResult>;

export interface OperatorTickDependencies {
  store: OperatorStore;
  processJob: OperatorJobProcessor;
  /** Wall clock used for cron matching and lease timestamps. */
  now?: () => Date;
  /** Monotonic clock used for the time budget (fakeable in tests). */
  monotonicNow?: () => number;
}

export interface OperatorTickOptions {
  /** Shared batch id for this tick. Defaults to the UTC minute bucket. */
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

function toScope(schedule: OperatorScheduleRow): TenantScope {
  return {
    tenantId: schedule.tenantId,
    propertyId: schedule.propertyId,
    targetUrl: schedule.targetUrl,
  };
}

function statusForResult(result: HealingRunResult): OperatorRunStatus {
  switch (result.status) {
    case "deployed":
      return "completed";
    case "queued":
      return "awaiting_approval";
    case "rolled_back":
    case "rejected":
    case "failed":
      return "failed";
  }
}

/**
 * Claim and process due schedules. Overlapping ticks that share `batchId`
 * produce exactly one run per schedule (DB unique constraint on
 * (tenant_id, batch_id, idempotency_key) + lease guard).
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
  const batchId = options.batchId ?? now.toISOString().slice(0, 16); // UTC minute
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
    if (!matchesCron(schedule.cron, now) || ranThisMinute(schedule.lastRunAt, now)) {
      summary.skipped += 1;
      continue;
    }

    const scope = toScope(schedule);
    const idempotencyKey = `${schedule.id}|${batchId}`;
    const runId = await store.acquireLease({
      scope,
      scheduleId: schedule.id,
      owner,
      until: leaseUntil,
      batchId,
      idempotencyKey,
    });
    if (!runId) {
      // Another overlapping tick (same batch) already owns this work.
      summary.skipped += 1;
      continue;
    }
    summary.claimed += 1;

    try {
      await store.runs.update(scope, runId, {
        status: "scanning",
        stage: "scan",
        cursor: { batchId, idempotencyKey },
      });
      await store.runs.update(scope, runId, { status: "triaging", stage: "triage" });

      const job: ScanJob = {
        id: runId,
        scheduleId: schedule.id,
        targetUrl: schedule.targetUrl,
        trigger: "cron",
        dueAt: now.toISOString(),
      };
      const result = await deps.processJob(job, { scope, runId, schedule, batchId });

      await store.runs.update(scope, runId, {
        status: result.status === "deployed" ? "deploying" : "drafting",
        stage: result.status === "deployed" ? "deploy" : "draft",
      });
      await store.runs.update(scope, runId, { status: "verifying", stage: "verify" });

      const terminal = statusForResult(result);
      await store.runs.update(scope, runId, {
        status: terminal,
        stage: "done",
        cursor: { batchId, idempotencyKey, resultStatus: result.status, patchId: result.patchId },
        finishedAt: wallClock().toISOString(),
        error: terminal === "failed" ? `healing run ${result.status}` : null,
      });
      await store.schedules.update(scope, schedule.id, { lastRunAt: now.toISOString() });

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
      await store.runs.update(scope, runId, {
        status: "failed",
        stage: "error",
        error: message,
        finishedAt: wallClock().toISOString(),
      });
      // Do not mark lastRunAt on failure: the schedule stays due for retry once
      // the lease expires, but the same batch key prevents a duplicate run.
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

/** Convenience types re-exported for the route/runtime wiring layer. */
export type { AuditReport, CmsConnector };
