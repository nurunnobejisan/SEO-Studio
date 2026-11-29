/**
 * In-memory TickStore double for WS1 PR 1b tests.
 *
 * Models the two database guarantees the tick relies on:
 *  - `operator_acquire_lease` only claims an enabled, unleased schedule and
 *    inserts a run row;
 *  - the unique (tenant_id, property_id, batch_id) constraint makes overlapping
 *    ticks with the same batch produce exactly one run.
 *
 * The critical section is intentionally synchronous (no `await`) so two
 * `Promise.all` ticks interleave exactly as they would at the DB boundary.
 */

import { randomUUID } from "node:crypto";
import type { OperatorRow } from "../../healing/supabase-adapters.ts";
import type {
  AcquireTickLeaseInput,
  TickScheduleRow,
  TickScope,
  TickStore,
} from "../../healing/operator-tick.ts";

export interface MemoryRunRow {
  id: string;
  tenant_id: string;
  property_id: string;
  schedule_id: string;
  batch_id: string;
  status: string;
  stage: string;
  cursor: Record<string, unknown>;
  lease_owner: string;
  lease_until: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export interface MemoryTickStore extends TickStore {
  schedules: TickScheduleRow[];
  runs: MemoryRunRow[];
}

export function createMemoryTickStore(properties: Record<string, string>): MemoryTickStore {
  const schedules: TickScheduleRow[] = [];
  const runs: MemoryRunRow[] = [];

  function scopeFor(scope: TickScope): void {
    if (properties[scope.propertyId] !== scope.tenantId) {
      throw new Error("property does not belong to the tenant");
    }
  }

  return {
    schedules,
    runs,

    async dueSchedules(_at, limit) {
      return schedules.filter((s) => s.enabled).slice(0, limit);
    },

    async acquireLease(input: AcquireTickLeaseInput) {
      const { scope, scheduleId, batchId, owner, until } = input;
      scopeFor(scope);
      const schedule = schedules.find(
        (s) => s.id === scheduleId && s.tenant_id === scope.tenantId && s.property_id === scope.propertyId,
      );
      if (!schedule || !schedule.enabled || (schedule.lease_until && schedule.lease_until > until)) {
        return null;
      }
      if (runs.some(
        (r) => r.tenant_id === scope.tenantId && r.property_id === scope.propertyId && r.batch_id === batchId,
      )) {
        return null;
      }
      schedule.lease_owner = owner;
      schedule.lease_until = until;
      const run: MemoryRunRow = {
        id: randomUUID(),
        tenant_id: scope.tenantId,
        property_id: scope.propertyId,
        schedule_id: scheduleId,
        batch_id: batchId,
        status: "queued",
        stage: "",
        cursor: {},
        lease_owner: owner,
        lease_until: until,
        started_at: null,
        finished_at: null,
        error: null,
      };
      runs.push(run);
      return run.id;
    },

    async releaseLease(scope, scheduleId, owner) {
      scopeFor(scope);
      const schedule = schedules.find(
        (s) => s.id === scheduleId && s.tenant_id === scope.tenantId && s.property_id === scope.propertyId,
      );
      if (schedule && schedule.lease_owner === owner) {
        schedule.lease_owner = null;
        schedule.lease_until = null;
      }
    },

    async updateRun(scope, runId, patch: OperatorRow) {
      scopeFor(scope);
      const run = runs.find(
        (r) => r.id === runId && r.tenant_id === scope.tenantId && r.property_id === scope.propertyId,
      );
      if (!run) throw new Error(`run ${runId} not found`);
      Object.assign(run, patch);
    },

    async updateSchedule(scope, scheduleId, patch: OperatorRow) {
      scopeFor(scope);
      const schedule = schedules.find(
        (s) => s.id === scheduleId && s.tenant_id === scope.tenantId && s.property_id === scope.propertyId,
      );
      if (!schedule) throw new Error(`schedule ${scheduleId} not found`);
      Object.assign(schedule, patch);
    },
  };
}

export function seedSchedule(
  store: MemoryTickStore,
  index: number,
  overrides: Partial<TickScheduleRow> = {},
): TickScheduleRow {
  const schedule: TickScheduleRow = {
    id: `schedule-${index}`,
    tenant_id: "11111111-1111-4111-8111-111111111111",
    property_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    target_url: `https://hotel.example/page-${index}`,
    cron: "* * * * *",
    enabled: true,
    last_run_at: null,
    lease_owner: null,
    lease_until: null,
    autopilot_policy: { enabled: false, maxRisk: "low" },
    ...overrides,
  };
  store.schedules.push(schedule);
  return schedule;
}
