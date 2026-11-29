/**
 * Supabase-backed stores for the healing scheduler and approval queue.
 *
 * healing/scheduler.ts and healing/approval.ts keep module-local Maps that are
 * fine for a single long-lived process, but on serverless (one instance per
 * invocation) schedules, queued jobs and pending approvals would silently
 * vanish. These adapters implement the same persistence ports
 * (`ScanStateStore` / `ApprovalStateStore`) on top of Supabase so any number of
 * instances see the same state. All writes are awaited — never fire-and-forget.
 *
 * Usage:
 *   const scheduler = createSupabaseScanScheduler(); // throws if Supabase unconfigured
 *   const approvals = createSupabaseApprovalQueue();
 *
 *   // or with an explicit fallback:
 *   const scheduler = isSupabaseConfigured() ? createSupabaseScanScheduler() : createScanScheduler();
 */

import "server-only";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  createApprovalQueue,
  type ApprovalQueue,
  type ApprovalStateStore,
} from "../../healing/approval";
import {
  createScanScheduler,
  type ScanScheduler,
  type ScanStateStore,
} from "../../healing/scheduler";
import type { ApprovalRequest, ScanJob, ScanSchedule } from "../../healing/types";

function scheduleToRow(schedule: ScanSchedule): Record<string, unknown> {
  return {
    id: schedule.id,
    target_url: schedule.targetUrl,
    cron: schedule.cron,
    enabled: schedule.enabled,
    last_run_at: schedule.lastRunAt ?? null,
  };
}

function rowToSchedule(row: Record<string, unknown>): ScanSchedule {
  return {
    id: row.id as string,
    targetUrl: row.target_url as string,
    cron: row.cron as string,
    enabled: (row.enabled as boolean | null) ?? true,
    ...(row.last_run_at ? { lastRunAt: row.last_run_at as string } : {}),
  };
}

function jobToRow(job: ScanJob): Record<string, unknown> {
  return {
    id: job.id,
    schedule_id: job.scheduleId ?? null,
    target_url: job.targetUrl,
    trigger: job.trigger,
    due_at: job.dueAt,
  };
}

function rowToJob(row: Record<string, unknown>): ScanJob {
  return {
    id: row.id as string,
    scheduleId: (row.schedule_id as string | null) ?? null,
    targetUrl: row.target_url as string,
    trigger: row.trigger as ScanJob["trigger"],
    dueAt: row.due_at as string,
  };
}

function requestToRow(request: ApprovalRequest): Record<string, unknown> {
  return {
    id: request.id,
    patch_id: request.patchId,
    target_url: request.targetUrl,
    triage: request.triage,
    diff: request.diff,
    status: request.status,
    reason: request.reason,
    note: request.note ?? null,
    created_at: request.createdAt,
    decided_at: request.decidedAt ?? null,
  };
}

function rowToRequest(row: Record<string, unknown>): ApprovalRequest {
  return {
    id: row.id as string,
    patchId: row.patch_id as string,
    targetUrl: row.target_url as string,
    triage: row.triage as ApprovalRequest["triage"],
    diff: (row.diff as ApprovalRequest["diff"]) ?? [],
    status: row.status as ApprovalRequest["status"],
    reason: row.reason as string,
    note: (row.note as string | null) ?? undefined,
    createdAt: row.created_at as string,
    decidedAt: (row.decided_at as string | null) ?? undefined,
  };
}

export function createSupabaseScanStateStore(): ScanStateStore {
  return {
    async listSchedules() {
      const { data, error } = await getSupabase().from("healing_scan_schedules").select("*");
      if (error || !data) return [];
      return data.map((row: Record<string, unknown>) => rowToSchedule(row));
    },
    async putSchedule(schedule) {
      const { error } = await getSupabase()
        .from("healing_scan_schedules")
        .upsert(scheduleToRow(schedule));
      if (error) throw new Error(`Failed to persist scan schedule: ${error.message}`);
    },
    async listJobs() {
      const { data, error } = await getSupabase()
        .from("healing_scan_jobs")
        .select("*")
        .order("due_at", { ascending: true });
      if (error || !data) return [];
      return data.map((row: Record<string, unknown>) => rowToJob(row));
    },
    async putJob(job) {
      const { error } = await getSupabase().from("healing_scan_jobs").upsert(jobToRow(job));
      if (error) throw new Error(`Failed to persist scan job: ${error.message}`);
    },
    async clearJobs() {
      const { error } = await getSupabase().from("healing_scan_jobs").delete().neq("id", "");
      if (error) throw new Error(`Failed to clear scan jobs: ${error.message}`);
    },
  };
}

export function createSupabaseApprovalStateStore(): ApprovalStateStore {
  return {
    async listRequests() {
      const { data, error } = await getSupabase()
        .from("healing_approval_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (error || !data) return [];
      return data.map((row: Record<string, unknown>) => rowToRequest(row));
    },
    async putRequest(request) {
      const { error } = await getSupabase()
        .from("healing_approval_requests")
        .upsert(requestToRow(request));
      if (error) throw new Error(`Failed to persist approval request: ${error.message}`);
    },
  };
}

/** ScanScheduler backed by Supabase. Throws when Supabase is not configured. */
export function createSupabaseScanScheduler(): ScanScheduler {
  return createScanScheduler(createSupabaseScanStateStore());
}

/** ApprovalQueue backed by Supabase. Throws when Supabase is not configured. */
export function createSupabaseApprovalQueue(): ApprovalQueue {
  return createApprovalQueue(createSupabaseApprovalStateStore());
}

/**
 * Scheduler with the production fallback chain: Supabase when configured,
 * in-memory Maps otherwise (dev/tests). Safe to call unconditionally.
 */
export function createSchedulerWithFallback(): ScanScheduler {
  return createScanScheduler(isSupabaseConfigured() ? createSupabaseScanStateStore() : undefined);
}

/**
 * Approval queue with the production fallback chain: Supabase when configured,
 * in-memory Map otherwise (dev/tests). Safe to call unconditionally.
 */
export function createApprovalQueueWithFallback(): ApprovalQueue {
  return createApprovalQueue(isSupabaseConfigured() ? createSupabaseApprovalStateStore() : undefined);
}
