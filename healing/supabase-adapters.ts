/**
 * Durable Supabase adapters for the operator loop (WS1 PR 1a).
 *
 * Async, tenant-scoped counterparts of the in-memory factories in
 * healing/{scheduler,approval,rollback-store,events}.ts, backed by the
 * `operator_*` tables created in supabase/migrations/0006_operator_v4.sql.
 *
 * Tenant model (ADR-v4-00 §2.2, operator decision 2026-11-29):
 *   tenant_id   = public.clients.id
 *   property_id = public.properties.id (must satisfy client_id = tenant_id)
 * Every query filters by BOTH ids — defense in depth on top of RLS — and the
 * scope is validated against the properties table before the adapter is
 * returned, so a mis-scoped construction fails fast instead of leaking.
 *
 * The adapters are typed against the minimal structural client
 * `OperatorSupabaseClient` so healing/ stays free of the supabase dependency
 * and tests can supply an in-memory fake. The real SupabaseClient is adapted
 * at the wiring boundary (WS1 PR 1b/1c), not here.
 *
 * The in-memory factories remain the reference implementation for the
 * synchronous healing pipeline; the gateway keeps using them until PR 1c
 * rewires it to these adapters.
 */

import { DEFAULT_AUTOPILOT_POLICY, evaluateApproval } from "./approval.ts";
import { previewPatchDiff } from "../cms/deploy.ts";
import type { RecordSnapshotInput } from "./rollback-store.ts";
import { matchesCron } from "./scheduler.ts";
import type { EmitInput } from "./events.ts";
import type {
  ApprovalRequest,
  ApprovalStatus,
  AutoPilotPolicy,
  FixPatch,
  HealingEvent,
  HealingEventType,
  HealingRunResult,
  PatchTriage,
  RiskTier,
  ScanJob,
  ScanSchedule,
  ScanTrigger,
  SnapshotRecord,
} from "./types.ts";

/* ------------------------------------------------------- client contract --- */

export interface OperatorRow {
  [column: string]: unknown;
}

export interface OperatorListResult {
  data: OperatorRow[] | null;
  error: unknown;
}

export interface OperatorSingleResult {
  data: OperatorRow | null;
  error: unknown;
}

/**
 * Minimal chainable query surface actually used by the adapters. Await the
 * builder itself for list results; use single()/maybeSingle() for one row.
 */
export interface OperatorQuery extends Promise<OperatorListResult> {
  select(columns?: string): OperatorQuery;
  eq(column: string, value: unknown): OperatorQuery;
  order(column: string, options?: { ascending?: boolean }): OperatorQuery;
  limit(count: number): OperatorQuery;
  insert(rows: OperatorRow | OperatorRow[]): OperatorQuery;
  update(values: OperatorRow): OperatorQuery;
  delete(): OperatorQuery;
  single(): Promise<OperatorSingleResult>;
  maybeSingle(): Promise<OperatorSingleResult>;
}

export interface OperatorSupabaseClient {
  from(table: string): OperatorQuery;
}

/* ----------------------------------------------------------- scope guards --- */

export interface OperatorScope {
  client: OperatorSupabaseClient;
  tenantId: string;
  propertyId: string;
}

/**
 * Throws unless `properties.id = propertyId` belongs to `tenantId`
 * (`properties.client_id = tenantId`). Called once per adapter construction;
 * every subsequent query re-filters by both ids anyway.
 */
export async function assertOperatorScope({ client, tenantId, propertyId }: OperatorScope): Promise<void> {
  if (!tenantId || !propertyId) {
    throw new Error("operator scope requires both tenantId and propertyId");
  }
  const { data, error } = await client
    .from("properties")
    .select("id")
    .eq("id", propertyId)
    .eq("client_id", tenantId)
    .maybeSingle();
  if (error) {
    throw new Error(`operator scope check failed: ${stringifyError(error)}`);
  }
  if (!data) {
    throw new Error(`property ${propertyId} does not belong to tenant ${tenantId}`);
  }
}

function stringifyError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

/* ----------------------------------------------------------- row mappers --- */

interface ScheduleRow extends OperatorRow {
  id: string;
  target_url: string;
  cron: string;
  enabled: boolean;
  last_run_at: string | null;
}

function rowToSchedule(row: ScheduleRow): ScanSchedule {
  return {
    id: row.id,
    targetUrl: row.target_url,
    cron: row.cron,
    enabled: row.enabled,
    lastRunAt: row.last_run_at ?? undefined,
  };
}

interface ProposalRow extends OperatorRow {
  id: string;
  patch_id: string;
  target_url: string;
  triage: PatchTriage;
  diff: unknown;
  status: "draft" | "pending" | "approved" | "rejected" | "edited" | "auto_approved";
  rationale: string;
  note: string | null;
  created_at: string;
  decided_at: string | null;
}

function rowToApprovalRequest(row: ProposalRow): ApprovalRequest {
  const status: ApprovalStatus =
    row.status === "auto_approved" ? "auto_approved" : (row.status as ApprovalStatus);
  return {
    id: row.id,
    patchId: row.patch_id,
    targetUrl: row.target_url,
    triage: row.triage,
    diff: Array.isArray(row.diff) ? (row.diff as ApprovalRequest["diff"]) : [],
    status,
    reason: row.note ?? row.rationale,
    createdAt: row.created_at,
    decidedAt: row.decided_at ?? undefined,
    note: row.note ?? undefined,
  };
}

interface SnapshotRow extends OperatorRow {
  id: string;
  version: number;
  patch_id: string;
  target_url: string;
  platform: SnapshotRecord["platform"];
  snapshot: Record<string, unknown>;
  reason: string;
  created_at: string;
}

function rowToSnapshot(row: SnapshotRow): SnapshotRecord {
  return {
    id: row.id,
    version: row.version,
    patchId: row.patch_id,
    targetUrl: row.target_url,
    platform: row.platform,
    snapshot: row.snapshot,
    createdAt: row.created_at,
    reason: row.reason,
  };
}

interface EventRow extends OperatorRow {
  id: string;
  type: string;
  level: HealingEvent["level"];
  message: string;
  patch_id: string | null;
  target_url: string | null;
  at: string;
  data: Record<string, unknown> | null;
}

function rowToEvent(row: EventRow): HealingEvent {
  return {
    id: row.id,
    type: row.type as HealingEventType,
    level: row.level,
    message: row.message,
    patchId: row.patch_id ?? undefined,
    targetUrl: row.target_url ?? undefined,
    at: row.at,
    data: row.data ?? undefined,
  };
}

const ALERT_TYPES: HealingEventType[] = ["alert", "rolled_back", "rejected", "edited"];

/* -------------------------------------------------------- scan scheduler --- */

/**
 * Durable ScanScheduler backed by `operator_schedules`. Due jobs materialize
 * as `operator_runs` rows with status `queued`; `batch_id` is the due-minute
 * key, and the table's `unique (tenant_id, property_id, batch_id)` constraint
 * makes overlapping ticks produce exactly one queued run per schedule.
 *
 * `drain()` is a read in the durable adapter (jobs are claimed via
 * lease_owner/lease_until in WS1 PR 1b) — it does not consume anything.
 */
export interface OperatorScanScheduler {
  register(input: { targetUrl: string; cron: string; enabled?: boolean; id?: string }): Promise<ScanSchedule>;
  list(): Promise<ScanSchedule[]>;
  setEnabled(id: string, enabled: boolean): Promise<ScanSchedule | null>;
  takeDue(now?: Date): Promise<ScanJob[]>;
  onCmsPublish(input: { targetUrl: string; now?: Date }): Promise<ScanJob>;
  manual(targetUrl: string, now?: Date): Promise<ScanJob>;
  queued(): Promise<ScanJob[]>;
  drain(): Promise<ScanJob[]>;
}

export async function createSupabaseScanScheduler(scope: OperatorScope): Promise<OperatorScanScheduler> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  async function insertQueuedRun(
    targetUrl: string,
    trigger: ScanTrigger,
    scheduleId: string | null,
    dueAt: Date,
    batchId: string | null,
  ): Promise<ScanJob> {
    const { data, error } = await client
      .from("operator_runs")
      .insert({
        tenant_id: tenantId,
        property_id: propertyId,
        schedule_id: scheduleId,
        status: "queued",
        stage: "scan",
        cursor: { trigger, targetUrl },
        batch_id: batchId,
      })
      .select()
      .single();
    if (error || !data) {
      throw new Error(`failed to queue scan job: ${stringifyError(error)}`);
    }
    return {
      id: String(data.id),
      scheduleId,
      targetUrl,
      trigger,
      dueAt: dueAt.toISOString(),
    };
  }

  const scheduler: OperatorScanScheduler = {
    async register({ targetUrl, cron, enabled = true, id }) {
      matchesCron(cron, new Date()); // fail fast on invalid expressions
      const { data, error } = await client
        .from("operator_schedules")
        .insert({
          ...(id ? { id } : {}),
          tenant_id: tenantId,
          property_id: propertyId,
          target_url: targetUrl,
          cron,
          enabled,
        })
        .select()
        .single();
      if (error || !data) {
        throw new Error(`failed to register schedule: ${stringifyError(error)}`);
      }
      return rowToSchedule(data as ScheduleRow);
    },

    async list() {
      const { data, error } = await client
        .from("operator_schedules")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .order("created_at", { ascending: false });
      if (error) {
        throw new Error(`failed to list schedules: ${stringifyError(error)}`);
      }
      return (data ?? []).map((row) => rowToSchedule(row as ScheduleRow));
    },

    async setEnabled(id, enabled) {
      const existing = await client
        .from("operator_schedules")
        .select("*")
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .maybeSingle();
      if (existing.error) {
        throw new Error(`failed to load schedule: ${stringifyError(existing.error)}`);
      }
      if (!existing.data) {
        return null;
      }
      const { error } = await client
        .from("operator_schedules")
        .update({ enabled, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId);
      if (error) {
        throw new Error(`failed to update schedule: ${stringifyError(error)}`);
      }
      return { ...rowToSchedule(existing.data as ScheduleRow), enabled };
    },

    async takeDue(now = new Date()) {
      const schedules = await this.list();
      const minuteKey = `minute_${Math.floor(now.getTime() / 60000)}`;
      for (const schedule of schedules) {
        if (!schedule.enabled || !matchesCron(schedule.cron, now)) {
          continue;
        }
        const ranThisMinute =
          schedule.lastRunAt !== undefined &&
          Math.floor(new Date(schedule.lastRunAt).getTime() / 60000) === Math.floor(now.getTime() / 60000);
        if (ranThisMinute) {
          continue;
        }
        const { error } = await client
          .from("operator_schedules")
          .update({ last_run_at: now.toISOString(), updated_at: now.toISOString() })
          .eq("id", schedule.id)
          .eq("tenant_id", tenantId)
          .eq("property_id", propertyId);
        if (error) {
          throw new Error(`failed to stamp schedule ${schedule.id}: ${stringifyError(error)}`);
        }
        // The unique (tenant_id, property_id, batch_id) constraint makes the
        // second overlapping tick a no-op here.
        await insertQueuedRun(schedule.targetUrl, "cron", schedule.id, now, minuteKey);
      }
      return this.queued();
    },

    async onCmsPublish({ targetUrl, now = new Date() }) {
      return insertQueuedRun(targetUrl, "webhook", null, now, null);
    },

    async manual(targetUrl, now = new Date()) {
      return insertQueuedRun(targetUrl, "manual", null, now, null);
    },

    async queued() {
      const { data, error } = await client
        .from("operator_runs")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("status", "queued")
        .order("created_at", { ascending: true });
      if (error) {
        throw new Error(`failed to list queued runs: ${stringifyError(error)}`);
      }
      return (data ?? []).map((row) => {
        const cursor = (row.cursor ?? {}) as { trigger?: ScanTrigger; targetUrl?: string };
        return {
          id: String(row.id),
          scheduleId: (row.schedule_id as string | null) ?? null,
          targetUrl: cursor.targetUrl ?? "",
          trigger: cursor.trigger ?? "manual",
          dueAt: String(row.created_at),
        } satisfies ScanJob;
      });
    },

    async drain() {
      // Read-only on purpose: durable jobs are claimed with a lease in PR 1b,
      // never silently consumed.
      return this.queued();
    },
  };
  return scheduler;
}

/* --------------------------------------------------------- approval queue --- */

/**
 * Durable ApprovalQueue: submissions land in `fix_proposals`, decisions also
 * append an immutable row to `approvals` (the decision ledger). Auto-approvals
 * are recorded with the evaluated policy snapshot, per ADR §2.3.
 */
export interface OperatorApprovalQueue {
  submit(input: {
    patch: FixPatch;
    triage: PatchTriage;
    policy?: AutoPilotPolicy;
    approveAll?: boolean;
    now?: string;
  }): Promise<ApprovalRequest>;
  get(id: string): Promise<ApprovalRequest | null>;
  list(): Promise<ApprovalRequest[]>;
  pending(): Promise<ApprovalRequest[]>;
  decide(
    id: string,
    status: Extract<ApprovalStatus, "approved" | "rejected" | "edited">,
    note?: string,
    now?: string,
    editedDiff?: unknown,
  ): Promise<ApprovalRequest | null>;
}

export async function createSupabaseApprovalQueue(scope: OperatorScope): Promise<OperatorApprovalQueue> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  async function scopedProposal(id: string): Promise<ProposalRow | null> {
    const { data, error } = await client
      .from("fix_proposals")
      .select("*")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .eq("property_id", propertyId)
      .maybeSingle();
    if (error) {
      throw new Error(`failed to load proposal ${id}: ${stringifyError(error)}`);
    }
    return (data as ProposalRow | null) ?? null;
  }

  const queue: OperatorApprovalQueue = {
    async submit({ patch, triage, policy = DEFAULT_AUTOPILOT_POLICY, approveAll, now }) {
      const decision = evaluateApproval(triage, policy, { approveAll });
      const at = now ?? new Date().toISOString();
      const status = decision.status === "pending" ? "pending" : decision.status;
      const decided = decision.status !== "pending";

      const { data, error } = await client
        .from("fix_proposals")
        .insert({
          tenant_id: tenantId,
          property_id: propertyId,
          patch_id: patch.patchId,
          target_url: patch.targetUrl,
          triage,
          diff: previewPatchDiff(patch),
          risk: triage.overallRisk,
          rationale: decision.reason,
          status,
          decided_at: decided ? at : null,
        })
        .select()
        .single();
      if (error || !data) {
        throw new Error(`failed to submit proposal: ${stringifyError(error)}`);
      }
      const row = data as ProposalRow;

      if (decided) {
        const { error: approvalError } = await client.from("approvals").insert({
          tenant_id: tenantId,
          property_id: propertyId,
          proposal_id: row.id,
          decision: decision.status,
          decided_by: "auto-pilot",
          decided_at: at,
          policy_snapshot: policy,
        });
        if (approvalError) {
          throw new Error(`failed to record approval: ${stringifyError(approvalError)}`);
        }
      }
      return rowToApprovalRequest(row);
    },

    async get(id) {
      const row = await scopedProposal(id);
      return row ? rowToApprovalRequest(row) : null;
    },

    async list() {
      const { data, error } = await client
        .from("fix_proposals")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .order("created_at", { ascending: false });
      if (error) {
        throw new Error(`failed to list proposals: ${stringifyError(error)}`);
      }
      return (data ?? []).map((row) => rowToApprovalRequest(row as ProposalRow));
    },

    async pending() {
      const all = await this.list();
      return all.filter((request) => request.status === "pending");
    },

    async decide(id, status, note, now, editedDiff) {
      const row = await scopedProposal(id);
      if (!row) {
        return null;
      }
      const at = now ?? new Date().toISOString();
      const reason =
        note ??
        (status === "approved"
          ? "Operator approved."
          : status === "edited"
            ? "Operator edited the proposed fix."
            : "Operator rejected.");
      const { error } = await client
        .from("fix_proposals")
        .update({
          status,
          note: note ?? reason,
          decided_at: at,
          updated_at: at,
          ...(status === "edited"
            ? { human_edited: true, diff: editedDiff ?? row.diff }
            : {}),
        })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId);
      if (error) {
        throw new Error(`failed to record decision: ${stringifyError(error)}`);
      }
      const { error: ledgerError } = await client.from("approvals").insert({
        tenant_id: tenantId,
        property_id: propertyId,
        proposal_id: id,
        decision: status,
        decided_by: "operator",
        decided_at: at,
        comment: note ?? "",
        policy_snapshot: {},
        ...(status === "edited" ? { edited_diff: editedDiff ?? null } : {}),
      });
      if (ledgerError) {
        throw new Error(`failed to append approval ledger row: ${stringifyError(ledgerError)}`);
      }
      return {
        ...rowToApprovalRequest(row),
        status,
        note,
        decidedAt: at,
        diff: status === "edited" ? ((editedDiff ?? row.diff) as ApprovalRequest["diff"]) : rowToApprovalRequest(row).diff,
        reason,
      };
    },
  };
  return queue;
}

/* --------------------------------------------------------- rollback store --- */

/**
 * Durable RollbackStore backed by `rollback_snapshots`; versions increment per
 * (tenant, property, target_url) via the unique constraint.
 */
export interface OperatorRollbackStore {
  record(input: RecordSnapshotInput): Promise<SnapshotRecord>;
  get(id: string): Promise<SnapshotRecord | null>;
  latest(targetUrl: string): Promise<SnapshotRecord | null>;
  history(targetUrl: string): Promise<SnapshotRecord[]>;
  size(): Promise<number>;
}

export async function createSupabaseRollbackStore(scope: OperatorScope): Promise<OperatorRollbackStore> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  async function historyRows(targetUrl: string): Promise<SnapshotRow[]> {
    const { data, error } = await client
      .from("rollback_snapshots")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("property_id", propertyId)
      .eq("target_url", targetUrl)
      .order("version", { ascending: true });
    if (error) {
      throw new Error(`failed to load snapshot history: ${stringifyError(error)}`);
    }
    return (data ?? []) as SnapshotRow[];
  }

  return {
    async record(input) {
      const history = await historyRows(input.targetUrl);
      const nextVersion = history.reduce((max, row) => Math.max(max, row.version), 0) + 1;
      const { data, error } = await client
        .from("rollback_snapshots")
        .insert({
          tenant_id: tenantId,
          property_id: propertyId,
          patch_id: input.patchId,
          target_url: input.targetUrl,
          platform: input.platform,
          version: nextVersion,
          snapshot: input.snapshot,
          reason: input.reason ?? "pre-deploy snapshot",
          created_at: input.now ?? new Date().toISOString(),
        })
        .select()
        .single();
      if (error || !data) {
        throw new Error(`failed to record snapshot: ${stringifyError(error)}`);
      }
      return rowToSnapshot(data as SnapshotRow);
    },

    async get(id) {
      const { data, error } = await client
        .from("rollback_snapshots")
        .select("*")
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .maybeSingle();
      if (error) {
        throw new Error(`failed to load snapshot ${id}: ${stringifyError(error)}`);
      }
      return data ? rowToSnapshot(data as SnapshotRow) : null;
    },

    async latest(targetUrl) {
      const history = await historyRows(targetUrl);
      return history.length > 0 ? rowToSnapshot(history[history.length - 1]!) : null;
    },

    async history(targetUrl) {
      return (await historyRows(targetUrl)).map(rowToSnapshot);
    },

    async size() {
      const { data, error } = await client
        .from("rollback_snapshots")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId);
      if (error) {
        throw new Error(`failed to count snapshots: ${stringifyError(error)}`);
      }
      return (data ?? []).length;
    },
  };
}

/* ------------------------------------------------------------- event bus --- */

/**
 * Durable HealingEventBus backed by the append-only `operator_events` table.
 * `subscribe` still works for in-process listeners only; cross-process
 * fan-out arrives with the tick's realtime wiring in PR 1b.
 */
export interface OperatorEventBus {
  emit(input: EmitInput): Promise<HealingEvent>;
  all(): Promise<HealingEvent[]>;
  byType(type: HealingEventType): Promise<HealingEvent[]>;
  alerts(): Promise<HealingEvent[]>;
  subscribe(listener: (event: HealingEvent) => void): () => void;
}

export async function createSupabaseHealingEventBus(scope: OperatorScope): Promise<OperatorEventBus> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;
  const listeners = new Set<(event: HealingEvent) => void>();

  async function selectEvents(): Promise<HealingEvent[]> {
    const { data, error } = await client
      .from("operator_events")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("property_id", propertyId)
      .order("at", { ascending: true });
    if (error) {
      throw new Error(`failed to read operator events: ${stringifyError(error)}`);
    }
    return (data ?? []).map((row) => rowToEvent(row as EventRow));
  }

  return {
    async emit(input) {
      const row = {
        tenant_id: tenantId,
        property_id: propertyId,
        type: input.type,
        level: input.level ?? (ALERT_TYPES.includes(input.type) ? "warning" : "info"),
        message: input.message,
        patch_id: input.patchId ?? null,
        target_url: input.targetUrl ?? null,
        at: input.at ?? new Date().toISOString(),
        data: input.data ?? {},
      };
      const { data, error } = await client.from("operator_events").insert(row).select().single();
      if (error || !data) {
        throw new Error(`failed to persist operator event: ${stringifyError(error)}`);
      }
      const event = rowToEvent(data as EventRow);
      for (const listener of listeners) {
        listener(event);
      }
      return event;
    },

    all: selectEvents,

    async byType(type) {
      return (await selectEvents()).filter((event) => event.type === type);
    },

    async alerts() {
      return (await selectEvents()).filter(
        (event) => event.level === "error" || ALERT_TYPES.includes(event.type),
      );
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/* --------------------------------------------------- failed-verification issue --- */

export interface FailedVerificationIssueInput {
  runId: string;
  patchId: string;
  issueKey: string;
  category: string;
  risk: RiskTier;
  evidence: Record<string, unknown>;
  at: string;
}

export interface IssueRecord {
  id: string;
  issueKey: string;
  status: "open" | "reopened";
}

export interface OperatorIssueSink {
  /** Opens a new issue, or reopens the existing one for the same issue key. */
  openFailedVerificationIssue(input: FailedVerificationIssueInput): Promise<IssueRecord>;
}

/** Stable, opaque issue key from the failed checks — no free text goes into the key. */
function verificationIssueKey(result: HealingRunResult): string {
  const reasons = result.verification?.errors ?? result.deployment?.errors ?? [];
  const basis = [result.targetUrl, result.patchId, ...reasons].join("|");
  let hash = 2166136261;
  for (let index = 0; index < basis.length; index += 1) {
    hash ^= basis.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `verify_failed:${(hash >>> 0).toString(16)}`;
}

/** A failed verification must never report success: map the run to an issue. */
export function failedVerificationIssueInput(
  result: HealingRunResult,
  at: string = result.finishedAt,
): FailedVerificationIssueInput {
  return {
    runId: result.runId,
    patchId: result.patchId,
    issueKey: verificationIssueKey(result),
    category: "verification_failed",
    risk: result.approval.triage.overallRisk,
    evidence: {
      pipelineRunId: result.runId,
      status: result.status,
      patchId: result.patchId,
      snapshotId: result.snapshotId,
      errors: result.verification?.errors ?? result.deployment?.errors ?? [],
      verifiedAt: result.verification?.verifiedAt ?? null,
    },
    at,
  };
}

export async function createSupabaseIssueSink(scope: OperatorScope): Promise<OperatorIssueSink> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  return {
    async openFailedVerificationIssue(input) {
      const { data: existing, error: readError } = await client
        .from("healing_issues")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("issue_key", input.issueKey)
        .maybeSingle();
      if (readError) {
        throw new Error(`failed to read healing issue: ${stringifyError(readError)}`);
      }

      if (existing) {
        const { data, error } = await client
          .from("healing_issues")
          .update({
            status: "reopened",
            risk: input.risk,
            category: input.category,
            evidence: input.evidence,
            run_id: input.runId,
            resolved_at: null,
            updated_at: input.at,
          })
          .eq("id", existing.id)
          .eq("tenant_id", tenantId)
          .eq("property_id", propertyId)
          .select()
          .single();
        if (error || !data) {
          throw new Error(`failed to reopen healing issue: ${stringifyError(error)}`);
        }
        return { id: String(data.id), issueKey: input.issueKey, status: "reopened" };
      }

      const { data, error } = await client
        .from("healing_issues")
        .insert({
          tenant_id: tenantId,
          property_id: propertyId,
          run_id: input.runId,
          issue_key: input.issueKey,
          category: input.category,
          risk: input.risk,
          status: "open",
          evidence: input.evidence,
          first_seen_at: input.at,
          created_at: input.at,
        })
        .select()
        .single();
      if (error || !data) {
        throw new Error(`failed to open healing issue: ${stringifyError(error)}`);
      }
      return { id: String(data.id), issueKey: input.issueKey, status: "open" };
    },
  };
}

/* ------------------------------------------------------- deployment ledger --- */

/**
 * Writes one durable, tenant-scoped `deployments` row per healed run. The table
 * is the source for the Operator UI's deployment list and one-call rollback, so
 * a run that deploys (or attempts to) must be recorded exactly once.
 */
export interface OperatorDeploymentRecorder {
  record(
    result: HealingRunResult,
  ): Promise<{ id: string; status: string; deduplicated: boolean } | null>;
}

function deploymentStatusFor(result: HealingRunResult): string | null {
  if (!result.deployment && !result.verification) return null;
  // A failed re-verification auto-rolls back; the ADR requires the deployment
  // itself to be marked failed (the rollback is audited separately as an event).
  if (result.status === "rolled_back") return "failed";
  if (result.status === "deployed") return "deployed";
  if (result.status === "queued") return "queued";
  if (result.status === "failed") return "failed";
  return null; // rejected/awaiting approval: no deployment to record
}

export async function createSupabaseDeploymentRecorder(
  scope: OperatorScope,
): Promise<OperatorDeploymentRecorder> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  return {
    async record(result) {
      const status = deploymentStatusFor(result);
      if (!status) return null;
      const key = result.runId;

      const { data: existing, error: readError } = await client
        .from("deployments")
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("idempotency_key", key)
        .maybeSingle();
      if (readError) throw new Error(`failed to read deployment: ${stringifyError(readError)}`);
      if (existing) {
        return { id: String(existing.id), status: String(existing.status), deduplicated: true };
      }

      const { data, error } = await client
        .from("deployments")
        .insert({
          tenant_id: tenantId,
          property_id: propertyId,
          cms_target: result.targetUrl,
          snapshot_id: result.snapshotId,
          status,
          applied: result.deployment?.applied ?? 0,
          errors: result.verification?.errors ?? result.deployment?.errors ?? [],
          idempotency_key: key,
          deployed_at: result.deployment?.timestamp ?? result.finishedAt,
          created_at: result.startedAt,
          updated_at: result.finishedAt,
        })
        .select()
        .single();
      if (error) throw new Error(`failed to record deployment: ${stringifyError(error)}`);
      if (!data) throw new Error("failed to record deployment: no row returned");
      return { id: String(data.id), status, deduplicated: false };
    },
  };
}
