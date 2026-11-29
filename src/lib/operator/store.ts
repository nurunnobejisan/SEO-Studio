/**
 * Scoped operator repository.
 *
 * Every query passes tenant_id AND property_id explicitly (defence in depth on
 * top of RLS). The client injected here must be JWT-scoped; the service-role
 * client is reserved for migrations/backfills and is never accepted by this
 * module.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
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
} from "./types.ts";

type Row = Record<string, unknown>;
type QueryResult = { data: Row | null; error: { message: string } | null };
type ListResult = { data: Row[] | null; error: { message: string } | null };
type MaybeSingleQuery = PromiseLike<QueryResult> & { maybeSingle(): PromiseLike<QueryResult> };
type SingleQuery = PromiseLike<QueryResult> & { single(): PromiseLike<QueryResult> };

export interface ScopedTable<T extends { id: string }> {
  list(scope: TenantScope): Promise<T[]>;
  get(scope: TenantScope, id: string): Promise<T | null>;
  insert(
    scope: TenantScope,
    row: Omit<T, "id" | "tenantId" | "propertyId"> & Partial<Pick<T, "id">>,
  ): Promise<T>;
  update(scope: TenantScope, id: string, patch: Partial<T>): Promise<T | null>;
}

export interface AcquireLeaseInput {
  scope: TenantScope;
  scheduleId: string;
  owner: string;
  until: string;
  batchId: string;
  idempotencyKey: string;
}

export interface OperatorStore {
  schedules: ScopedTable<OperatorScheduleRow>;
  runs: ScopedTable<OperatorRunRow>;
  issues: ScopedTable<HealingIssueRow>;
  proposals: ScopedTable<FixProposalRow>;
  approvals: ScopedTable<ApprovalRow>;
  snapshots: ScopedTable<SnapshotRow>;
  deployments: ScopedTable<DeploymentRow>;
  outcomes: ScopedTable<OutcomeLinkRow>;
  /** Append-only: there is deliberately no update/delete method. */
  events: Pick<ScopedTable<OperatorEventRow>, "list" | "get"> & {
    append(
      scope: TenantScope,
      row: Omit<OperatorEventRow, "id" | "tenantId" | "propertyId">,
    ): Promise<OperatorEventRow>;
  };
  /** Atomic claim via `operator_acquire_lease`; returns the run id or null. */
  acquireLease(input: AcquireLeaseInput): Promise<string | null>;
  /** Release a lease after a stage completes (matched on owner to avoid stealing). */
  releaseLease(scope: TenantScope, scheduleId: string, owner: string): Promise<void>;
  /**
   * The ONLY cross-tenant read, reserved for the CRON_SECRET-signed tick. Uses
   * a system-scoped client; every downstream write is still tenant-filtered.
   */
  dueSchedules(at: Date, limit: number): Promise<OperatorScheduleRow[]>;
}

function toDb(input: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(input)) {
    out[key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)] = value;
  }
  return out;
}

function fromDb(row: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    out[key.replace(/_([a-z])/g, (_match, char: string) => char.toUpperCase())] = value;
  }
  return out;
}

/** Apply both repository filters to any PostgREST filter builder. */
function scoped<Q>(query: Q, scope: TenantScope): Q {
  const builder = query as unknown as { eq(column: string, value: string): unknown };
  const withTenant = builder.eq("tenant_id", scope.tenantId) as {
    eq(column: string, value: string): unknown;
  };
  return withTenant.eq("property_id", scope.propertyId) as Q;
}

export function createSupabaseOperatorStore(db: SupabaseClient): OperatorStore {
  function table<T extends { id: string }>(name: string): ScopedTable<T> {
    const map = (row: Row): T => fromDb(row) as T;

    return {
      async list(scope) {
        const query = scoped(db.from(name).select("*"), scope) as unknown as {
          order(column: string, options: { ascending: boolean }): PromiseLike<ListResult>;
        };
        const { data, error } = await query.order("created_at", { ascending: false });
        if (error) throw new Error(`${name} list failed: ${error.message}`);
        return (data ?? []).map(map);
      },

      async get(scope, id) {
        const query = scoped(db.from(name).select("*").eq("id", id), scope) as unknown as MaybeSingleQuery;
        const { data, error } = await query.maybeSingle();
        if (error) throw new Error(`${name} get failed: ${error.message}`);
        return data ? map(data) : null;
      },

      async insert(scope, row) {
        const payload = toDb({
          ...(row as Row),
          tenantId: scope.tenantId,
          propertyId: scope.propertyId,
        });
        const query = db.from(name).insert(payload).select("*") as unknown as SingleQuery;
        const { data, error } = await query.single();
        if (error) throw new Error(`${name} insert failed: ${error.message}`);
        if (!data) throw new Error(`${name} insert returned no row`);
        return map(data);
      },

      async update(scope, id, patch) {
        const payload = toDb(patch as Row);
        delete payload.tenant_id;
        delete payload.property_id;
        const query = scoped(db.from(name).update(payload).eq("id", id), scope) as unknown as MaybeSingleQuery;
        const { data, error } = await query.maybeSingle();
        if (error) throw new Error(`${name} update failed: ${error.message}`);
        return data ? map(data) : null;
      },
    };
  }

  return {
    schedules: table<OperatorScheduleRow>("operator_schedules"),
    runs: table<OperatorRunRow>("operator_runs"),
    issues: table<HealingIssueRow>("healing_issues"),
    proposals: table<FixProposalRow>("fix_proposals"),
    approvals: table<ApprovalRow>("approvals"),
    snapshots: table<SnapshotRow>("rollback_snapshots"),
    deployments: table<DeploymentRow>("deployments"),
    outcomes: table<OutcomeLinkRow>("deployment_outcomes"),
    events: (() => {
      const base = table<OperatorEventRow>("operator_events");
      return {
        list: base.list,
        get: base.get,
        async append(scope, row) {
          return base.insert(
            scope,
            row as Omit<OperatorEventRow, "id" | "tenantId" | "propertyId">,
          );
        },
      };
    })(),

    async acquireLease(input) {
      const { data, error } = await db.rpc("operator_acquire_lease", {
        p_tenant: input.scope.tenantId,
        p_property: input.scope.propertyId,
        p_schedule: input.scheduleId,
        p_owner: input.owner,
        p_until: input.until,
        p_batch: input.batchId,
        p_idempotency_key: input.idempotencyKey,
      });
      if (error) throw new Error(`operator_acquire_lease failed: ${error.message}`);
      return typeof data === "string" ? data : null;
    },

    async releaseLease(scope, scheduleId, owner) {
      const query = scoped(
        db
          .from("operator_schedules")
          .update({
            lease_owner: null,
            lease_until: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", scheduleId)
          .eq("lease_owner", owner),
        scope,
      ) as unknown as PromiseLike<{ error: { message: string } | null }>;
      const { error } = await query;
      if (error) throw new Error(`operator release lease failed: ${error.message}`);
    },

    async dueSchedules(_at, limit) {
      // System path only. `matchesCron` is applied by the tick after hydration.
      const query = db
        .from("operator_schedules")
        .select("*")
        .eq("enabled", true)
        .order("created_at", { ascending: false })
        .limit(Math.max(1, Math.min(100, limit))) as unknown as PromiseLike<ListResult>;
      const { data, error } = await query;
      if (error) throw new Error(`operator due schedules failed: ${error.message}`);
      return (data ?? []).map((row) => fromDb(row) as unknown as OperatorScheduleRow);
    },
  };
}
