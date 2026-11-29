/**
 * In-memory OperatorStore for tests. Mirrors the DB-level invariants of
 * `0006_operator_v4.sql`: both ids on every row, property→tenant consistency,
 * append-only events and idempotent leases. No module-level state.
 */

import type {
  AcquireLeaseInput,
  OperatorStore,
  ScopedTable,
} from "../../src/lib/operator/store.ts";
import type {
  ApprovalRow,
  DeploymentRow,
  FixProposalRow,
  HealingIssueRow,
  OperatorEventRow,
  OperatorRunRow,
  OperatorScheduleRow,
  OutcomeLinkRow,
  SnapshotRow,
  TenantScope,
} from "../../src/lib/operator/types.ts";

export interface MemoryOperatorStoreOptions {
  /** propertyId → tenantId, equivalent to properties.client_id. */
  properties: Record<string, string>;
}

function assertConsistent(scope: TenantScope, properties: Record<string, string>): void {
  if (properties[scope.propertyId] !== scope.tenantId) {
    throw new Error("property does not belong to the tenant");
  }
}

function memoryTable<T extends { id: string; tenantId: string; propertyId: string }>(
  rows: Map<string, T>,
  properties: Record<string, string>,
): ScopedTable<T> {
  return {
    async list(scope) {
      assertConsistent(scope, properties);
      return [...rows.values()]
        .filter((row) => row.tenantId === scope.tenantId && row.propertyId === scope.propertyId)
        .sort((a, b) =>
          "createdAt" in a && "createdAt" in b
            ? String(b.createdAt).localeCompare(String(a.createdAt))
            : 0,
        );
    },
    async get(scope, id) {
      assertConsistent(scope, properties);
      const row = rows.get(id);
      if (!row || row.tenantId !== scope.tenantId || row.propertyId !== scope.propertyId) {
        return null;
      }
      return row;
    },
    async insert(scope, input) {
      assertConsistent(scope, properties);
      const row = {
        ...(input as object),
        id: input.id ?? `row_${rows.size + 1}`,
        tenantId: scope.tenantId,
        propertyId: scope.propertyId,
      } as unknown as T;
      rows.set(row.id, row);
      return row;
    },
    async update(scope, id, patch) {
      assertConsistent(scope, properties);
      const current = await this.get(scope, id);
      if (!current) return null;
      const updated = { ...current, ...patch, tenantId: current.tenantId, propertyId: current.propertyId } as T;
      rows.set(id, updated);
      return updated;
    },
  };
}

export function createMemoryOperatorStore(options: MemoryOperatorStoreOptions): OperatorStore {
  const properties = { ...options.properties };
  const schedules = new Map<string, OperatorScheduleRow>();
  const runs = new Map<string, OperatorRunRow>();
  const issues = new Map<string, HealingIssueRow>();
  const proposals = new Map<string, FixProposalRow>();
  const approvals = new Map<string, ApprovalRow>();
  const snapshots = new Map<string, SnapshotRow>();
  const deployments = new Map<string, DeploymentRow>();
  const outcomes = new Map<string, OutcomeLinkRow>();
  const events = new Map<string, OperatorEventRow>();
  const leases = new Set<string>();

  return {
    schedules: memoryTable(schedules, properties),
    runs: memoryTable(runs, properties),
    issues: memoryTable(issues, properties),
    proposals: memoryTable(proposals, properties),
    approvals: memoryTable(approvals, properties),
    snapshots: memoryTable(snapshots, properties),
    deployments: memoryTable(deployments, properties),
    outcomes: memoryTable(outcomes, properties),
    events: {
      list: memoryTable(events, properties).list,
      get: memoryTable(events, properties).get,
      async append(scope, row) {
        assertConsistent(scope, properties);
        const event: OperatorEventRow = {
          ...row,
          id: `evt_${events.size + 1}`,
          tenantId: scope.tenantId,
          propertyId: scope.propertyId,
        };
        events.set(event.id, event);
        return event;
      },
    },

    async releaseLease(scope, scheduleId, owner) {
      assertConsistent(scope, properties);
      const schedule = await this.schedules.get(scope, scheduleId);
      if (!schedule || schedule.leaseOwner !== owner) return;
      await this.schedules.update(scope, scheduleId, {
        leaseOwner: null,
        leaseUntil: null,
      });
    },

    async dueSchedules(_at, limit) {
      return [...schedules.values()]
        .filter((schedule) => schedule.enabled)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },

    async acquireLease(input: AcquireLeaseInput) {
      assertConsistent(input.scope, properties);
      const schedule = await this.schedules.get(input.scope, input.scheduleId);
      if (!schedule || !schedule.enabled) return null;
      const leaseKey = `${schedule.id}|${input.batchId}|${input.idempotencyKey}`;
      if (leases.has(leaseKey)) return null;
      leases.add(leaseKey);
      const run = await this.runs.insert(input.scope, {
        scheduleId: schedule.id,
        batchId: input.batchId,
        idempotencyKey: input.idempotencyKey,
        status: "queued",
        stage: "scanning",
        cursor: {},
        leaseOwner: input.owner,
        leaseUntil: input.until,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        error: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      return run.id;
    },
  };
}
