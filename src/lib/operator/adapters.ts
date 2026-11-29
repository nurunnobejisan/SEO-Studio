/**
 * Supabase-backed implementations of the existing healing interfaces.
 *
 * The healing interfaces are synchronous. This module keeps a request-scoped
 * hydrated mirror and a write-through queue: reads stay synchronous, writes are
 * flushed explicitly before the HTTP response. No module-level mutable state —
 * every adapter instance owns its own mirror and queue.
 *
 * Production tick path uses `OperatorStore.acquireLease` directly (PR 1b); the
 * scheduler adapter's `takeDue` is for materialising due jobs only.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import type { PatchDiffEntry } from "../../../cms/types.ts";
import { previewPatchDiff } from "../../../cms/deploy.ts";
import { evaluateApproval, type ApprovalQueue } from "../../../healing/approval.ts";
import type {
  ApprovalRequest,
  AutoPilotPolicy,
  HealingEvent,
  HealingEventType,
  ScanJob,
  ScanSchedule,
  ScanTrigger,
  SnapshotRecord,
} from "../../../healing/types.ts";
import type { EmitInput, HealingEventBus } from "../../../healing/events.ts";
import type { RecordSnapshotInput, RollbackStore } from "../../../healing/rollback-store.ts";
import { matchesCron, type ScanScheduler } from "../../../healing/scheduler.ts";
import type { OperatorStore } from "./store.ts";
import type { OperatorScheduleRow, TenantScope } from "./types.ts";

export interface WriteQueue {
  push(task: () => Promise<void>): void;
  flush(): Promise<void>;
}

export function createWriteQueue(): WriteQueue {
  const tasks: Array<() => Promise<void>> = [];
  return {
    push(task) {
      tasks.push(task);
    },
    async flush() {
      while (tasks.length > 0) {
        const task = tasks.shift()!;
        await task();
      }
    },
  };
}

export interface SupabaseOperatorStores {
  scheduler: ScanScheduler;
  approvals: ApprovalQueue;
  rollbackStore: RollbackStore;
  events: HealingEventBus;
  /** Load the request's tenant/property rows into this instance's mirror. */
  hydrate(): Promise<void>;
  /** Await every queued write. Must be called before the HTTP response. */
  flush(): Promise<void>;
}

const ALERT_TYPES: HealingEventType[] = ["alert", "rolled_back", "rejected"];

export function createSupabaseOperatorStores(
  store: OperatorStore,
  scope: TenantScope,
  options: { now?: () => string } = {},
): SupabaseOperatorStores {
  const now = options.now ?? (() => new Date().toISOString());
  const writes = createWriteQueue();

  const scheduleRows = new Map<string, OperatorScheduleRow>();
  const approvalRequests = new Map<string, ApprovalRequest>();
  const snapshots = new Map<string, SnapshotRecord>();
  const eventLog: HealingEvent[] = [];
  const listeners = new Set<(event: HealingEvent) => void>();
  const jobs: ScanJob[] = [];

  function toSchedule(row: OperatorScheduleRow): ScanSchedule {
    return {
      id: row.id,
      targetUrl: row.targetUrl,
      cron: row.cron,
      enabled: row.enabled,
      ...(row.lastRunAt ? { lastRunAt: row.lastRunAt } : {}),
    };
  }

  function makeJob(targetUrl: string, trigger: ScanTrigger, scheduleId: string | null, at: Date): ScanJob {
    const job: ScanJob = {
      id: randomUUID(),
      scheduleId,
      targetUrl,
      trigger,
      dueAt: at.toISOString(),
    };
    jobs.push(job);
    return job;
  }

  function snapshotsHistory(targetUrl: string): SnapshotRecord[] {
    return [...snapshots.values()]
      .filter((record) => record.targetUrl === targetUrl)
      .sort((a, b) => a.version - b.version);
  }

  const scheduler: ScanScheduler = {
    register({ targetUrl, cron, enabled = true, id }) {
      matchesCron(cron, new Date());
      const at = now();
      const row: OperatorScheduleRow = {
        id: id ?? randomUUID(),
        tenantId: scope.tenantId,
        propertyId: scope.propertyId,
        targetUrl,
        cron,
        preset: null,
        enabled,
        autopilotPolicy: { enabled: false, maxRisk: "low" },
        lastRunAt: null,
        leaseOwner: null,
        leaseUntil: null,
        createdAt: at,
        updatedAt: at,
      };
      scheduleRows.set(row.id, row);
      writes.push(async () => {
        await store.schedules.insert(scope, row);
      });
      return toSchedule(row);
    },

    list() {
      return [...scheduleRows.values()].map(toSchedule);
    },

    setEnabled(id, enabled) {
      const row = scheduleRows.get(id);
      if (!row) return null;
      const updated = { ...row, enabled, updatedAt: now() };
      scheduleRows.set(id, updated);
      writes.push(async () => {
        await store.schedules.update(scope, id, { enabled, updatedAt: updated.updatedAt });
      });
      return toSchedule(updated);
    },

    takeDue(current = new Date()) {
      for (const row of scheduleRows.values()) {
        if (!row.enabled || !matchesCron(row.cron, current)) continue;
        const minute = Math.floor(current.getTime() / 60000);
        if (row.lastRunAt && Math.floor(new Date(row.lastRunAt).getTime() / 60000) === minute) continue;
        const lastRunAt = current.toISOString();
        scheduleRows.set(row.id, { ...row, lastRunAt });
        writes.push(async () => {
          await store.schedules.update(scope, row.id, { lastRunAt });
        });
        makeJob(row.targetUrl, "cron", row.id, current);
      }
      return [...jobs];
    },

    onCmsPublish({ targetUrl, now: at = new Date() }) {
      return makeJob(targetUrl, "webhook", null, at);
    },

    manual(targetUrl, at = new Date()) {
      return makeJob(targetUrl, "manual", null, at);
    },

    queued() {
      return [...jobs];
    },

    drain() {
      return jobs.splice(0, jobs.length);
    },
  };

  const approvals: ApprovalQueue = {
    submit({ patch, triage, policy, approveAll, now: at }) {
      const effectivePolicy: AutoPilotPolicy = policy ?? { enabled: false, maxRisk: "low" };
      const decision = evaluateApproval(triage, effectivePolicy, { approveAll });
      const timestamp = at ?? now();
      const proposalId = randomUUID();
      const requestId = randomUUID();
      const diff = previewPatchDiff(patch) as PatchDiffEntry[];

      const request: ApprovalRequest = {
        id: requestId,
        patchId: patch.patchId,
        targetUrl: patch.targetUrl,
        triage,
        diff,
        status: decision.status,
        reason: decision.reason,
        createdAt: timestamp,
        ...(decision.status === "pending" ? {} : { decidedAt: timestamp }),
      };
      approvalRequests.set(requestId, request);

      writes.push(async () => {
        await store.proposals.insert(scope, {
          id: proposalId,
          runId: null,
          issueId: null,
          patchId: patch.patchId,
          diff: diff as unknown[],
          risk: triage.overallRisk,
          rationale: decision.reason,
          evidenceUrls: [],
          status: "pending",
          humanEdited: false,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        await store.approvals.insert(scope, {
          id: requestId,
          proposalId,
          decision: decision.status,
          decidedBy: decision.status === "pending" ? null : "auto-pilot",
          decidedAt: decision.status === "pending" ? null : timestamp,
          comment: null,
          editedDiff: null,
          policySnapshot: effectivePolicy,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
      });
      return request;
    },

    get(id) {
      return approvalRequests.get(id) ?? null;
    },

    list() {
      return [...approvalRequests.values()];
    },

    pending() {
      return [...approvalRequests.values()].filter((request) => request.status === "pending");
    },

    decide(id, status, note, at) {
      const request = approvalRequests.get(id);
      if (!request) return null;
      const decidedAt = at ?? now();
      const updated: ApprovalRequest = {
        ...request,
        status,
        ...(note ? { note } : {}),
        decidedAt,
        reason: note ?? (status === "approved" ? "Operator approved." : "Operator rejected."),
      };
      approvalRequests.set(id, updated);
      writes.push(async () => {
        await store.approvals.update(scope, id, {
          decision: status,
          decidedBy: "operator",
          decidedAt,
          comment: note ?? null,
          updatedAt: decidedAt,
        });
      });
      return updated;
    },
  };

  const rollbackStore: RollbackStore = {
    record(input: RecordSnapshotInput) {
      const history = snapshotsHistory(input.targetUrl);
      const record: SnapshotRecord = {
        id: randomUUID(),
        version: history.length + 1,
        patchId: input.patchId,
        targetUrl: input.targetUrl,
        platform: input.platform,
        snapshot: input.snapshot,
        createdAt: input.now ?? now(),
        reason: input.reason ?? "pre-deploy snapshot",
      };
      snapshots.set(record.id, record);
      writes.push(async () => {
        await store.snapshots.insert(scope, {
          id: record.id,
          patchId: record.patchId,
          targetUrl: record.targetUrl,
          platform: record.platform,
          version: record.version,
          snapshot: record.snapshot,
          reason: record.reason,
          createdAt: record.createdAt,
          updatedAt: record.createdAt,
        });
      });
      return record;
    },

    get(id) {
      return snapshots.get(id) ?? null;
    },

    latest(targetUrl) {
      const history = snapshotsHistory(targetUrl);
      return history.length > 0 ? history[history.length - 1]! : null;
    },

    history(targetUrl) {
      return snapshotsHistory(targetUrl);
    },

    size() {
      return snapshots.size;
    },
  };

  const events: HealingEventBus = {
    emit(input: EmitInput) {
      const event: HealingEvent = {
        id: randomUUID(),
        type: input.type,
        level: input.level ?? (ALERT_TYPES.includes(input.type) ? "warning" : "info"),
        message: input.message,
        ...(input.patchId ? { patchId: input.patchId } : {}),
        ...(input.targetUrl ? { targetUrl: input.targetUrl } : {}),
        at: input.at ?? now(),
        ...(input.data ? { data: input.data } : {}),
      };
      eventLog.push(event);
      for (const listener of listeners) listener(event);
      const eventAt = event.at;
      const eventData = event.data ?? {};
      writes.push(async () => {
        await store.events.append(scope, {
          runId: null,
          type: event.type,
          level: event.level,
          message: event.message,
          actor: null,
          at: eventAt,
          data: eventData,
          createdAt: now(),
        });
      });
      return event;
    },

    all() {
      return [...eventLog];
    },

    byType(type) {
      return eventLog.filter((event) => event.type === type);
    },

    alerts() {
      return eventLog.filter((event) => event.level === "error" || ALERT_TYPES.includes(event.type));
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  return {
    scheduler,
    approvals,
    rollbackStore,
    events,
    async hydrate() {
      const [loadedSchedules, loadedApprovals, loadedSnapshots, loadedEvents] = await Promise.all([
        store.schedules.list(scope),
        store.approvals.list(scope),
        store.snapshots.list(scope),
        store.events.list(scope),
      ]);
      for (const row of loadedSchedules) scheduleRows.set(row.id, row);
      for (const row of loadedSnapshots) {
        snapshots.set(row.id, {
          id: row.id,
          version: row.version,
          patchId: row.patchId,
          targetUrl: row.targetUrl,
          platform: row.platform as SnapshotRecord["platform"],
          snapshot: row.snapshot,
          createdAt: row.createdAt,
          reason: row.reason,
        });
      }
      for (const row of loadedEvents) {
        eventLog.push({
          id: row.id,
          type: row.type as HealingEventType,
          level: row.level,
          message: row.message,
          at: row.at,
          ...(row.data ? { data: row.data } : {}),
        });
      }
      // Pending approvals are rehydrated as review items. The full PatchTriage
      // is request-local; the caller restores it from the proposal when needed.
      for (const row of loadedApprovals) {
        if (row.decision !== "pending") continue;
        approvalRequests.set(row.id, {
          id: row.id,
          patchId: row.proposalId,
          targetUrl: scope.targetUrl,
          triage: {
            mutations: [],
            overallRisk: "low",
            autoDeployable: false,
            requiresApproval: true,
            issues: [],
          },
          diff: [],
          status: "pending",
          reason: "Pending approval restored from durable store.",
          createdAt: row.createdAt,
        });
      }
    },
    flush: () => writes.flush(),
  };
}
