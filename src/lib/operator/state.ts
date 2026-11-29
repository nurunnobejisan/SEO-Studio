/**
 * Tenant-scoped read/config/rollback surface for the v4 Operator UI (WS1 PR 1d).
 *
 * Every query starts from a scope that was derived from the signed-in principal
 * (`client_members`) and always filters on both tenant_id and property_id. There
 * is no module-level mutable state; a new reader is built per request.
 */

import "server-only";
import {
  assertOperatorScope,
  type OperatorRow,
  type OperatorScope,
} from "../../../healing/supabase-adapters.ts";
import type { MaybePromise } from "../../../healing/types.ts";

export class OperatorStateError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "OperatorStateError";
  }
}

/* ----------------------------------------------------------------- views --- */

export interface OperatorScheduleView {
  id: string;
  targetUrl: string;
  cron: string;
  preset: string;
  enabled: boolean;
  autopilotPolicy: { enabled: boolean; maxRisk: "low" | "medium" | "high" };
  lastRunAt: string | null;
}

export interface OperatorProposalView {
  id: string;
  patchId: string;
  targetUrl: string;
  triage: unknown;
  diff: unknown;
  risk: string;
  status: string;
  note: string;
  createdAt: string;
  decidedAt: string | null;
}

export interface OperatorIssueView {
  id: string;
  issueKey: string;
  category: string;
  risk: string;
  status: string;
  evidence: unknown;
  firstSeenAt: string;
}

export interface OperatorEventView {
  id: string;
  runId: string | null;
  type: string;
  level: string;
  message: string;
  at: string;
}

export interface OperatorDeploymentView {
  id: string;
  snapshotId: string | null;
  cmsTarget: string;
  status: string;
  applied: number;
  errors: unknown;
  deployedAt: string | null;
  createdAt: string;
}

export interface OperatorState {
  schedules: OperatorScheduleView[];
  proposals: OperatorProposalView[];
  issues: OperatorIssueView[];
  events: OperatorEventView[];
  deployments: OperatorDeploymentView[];
}

/* ---------------------------------------------------------------- helpers --- */

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const bool = (value: unknown): boolean => value === true;
const num = (value: unknown): number => (typeof value === "number" ? value : 0);
const iso = (value: unknown): string => (typeof value === "string" ? value : "");

function rowToSchedule(row: OperatorRow): OperatorScheduleView {
  const policy = (row.autopilot_policy ?? {}) as Record<string, unknown>;
  return {
    id: String(row.id),
    targetUrl: str(row.target_url),
    cron: str(row.cron),
    preset: str(row.preset),
    enabled: bool(row.enabled),
    autopilotPolicy: {
      enabled: bool(policy.enabled),
      maxRisk: (["low", "medium", "high"].includes(str(policy.maxRisk))
        ? policy.maxRisk
        : "low") as "low" | "medium" | "high",
    },
    lastRunAt: typeof row.last_run_at === "string" ? row.last_run_at : null,
  };
}

function rowToProposal(row: OperatorRow): OperatorProposalView {
  return {
    id: String(row.id),
    patchId: str(row.patch_id),
    targetUrl: str(row.target_url),
    triage: row.triage ?? {},
    diff: row.diff ?? [],
    risk: str(row.risk) || "low",
    status: str(row.status),
    note: str(row.note),
    createdAt: iso(row.created_at),
    decidedAt: typeof row.decided_at === "string" ? row.decided_at : null,
  };
}

function rowToIssue(row: OperatorRow): OperatorIssueView {
  return {
    id: String(row.id),
    issueKey: str(row.issue_key),
    category: str(row.category),
    risk: str(row.risk) || "low",
    status: str(row.status),
    evidence: row.evidence ?? {},
    firstSeenAt: iso(row.first_seen_at ?? row.created_at),
  };
}

function rowToEvent(row: OperatorRow): OperatorEventView {
  return {
    id: String(row.id),
    runId: typeof row.run_id === "string" ? row.run_id : null,
    type: str(row.type),
    level: str(row.level) || "info",
    message: str(row.message),
    at: iso(row.at ?? row.created_at),
  };
}

function rowToDeployment(row: OperatorRow): OperatorDeploymentView {
  return {
    id: String(row.id),
    snapshotId: typeof row.snapshot_id === "string" ? row.snapshot_id : null,
    cmsTarget: str(row.cms_target),
    status: str(row.status),
    applied: num(row.applied),
    errors: row.errors ?? [],
    deployedAt: typeof row.deployed_at === "string" ? row.deployed_at : null,
    createdAt: iso(row.created_at),
  };
}

function validCron(expression: string): boolean {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const bounds: Array<[number, number]> = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ];
  return parts.every((part, index) =>
    part.split(",").every((piece) => {
      const [range, step] = piece.split("/");
      if (step !== undefined && (!/^\d+$/.test(step) || Number(step) < 1)) return false;
      if (range === "*" || range === "?") return true;
      const values = range!.split("-").map(Number);
      if (values.length > 2 || values.some((value) => !Number.isInteger(value))) return false;
      return values.every((value) => value >= bounds[index]![0] && value <= bounds[index]![1]);
    }),
  );
}

/** Presets offered by the UI; Hobby-safe daily is the default. */
export const CRON_PRESETS = {
  daily: "0 3 * * *",
  hourly: "0 * * * *",
  every15m: "*/15 * * * *",
} as const;
export type CronPreset = keyof typeof CRON_PRESETS;

/* ----------------------------------------------------------------- reader --- */

export interface OperatorStateReader {
  state(): Promise<OperatorState>;
  configureSchedule(input: ConfigureScheduleInput): Promise<OperatorScheduleView>;
  rollbackDeployment(input: RollbackInput): Promise<RollbackResult>;
}

export interface ConfigureScheduleInput {
  scheduleId?: string;
  targetUrl: string;
  cron: string;
  preset?: string;
  enabled: boolean;
  autopilotPolicy?: { enabled: boolean; maxRisk: string };
}

export interface RollbackInput {
  deploymentId: string;
  /** called with the exact stored snapshot; implemented by the connector resolver */
  restore: (targetUrl: string, snapshot: Record<string, unknown>) => MaybePromise<void>;
  actor?: string;
  at?: string;
}

export interface RollbackResult {
  deploymentId: string;
  snapshotId: string | null;
  targetUrl: string;
  status: "rolled_back";
  deduplicated: boolean;
}

export async function createOperatorStateReader(scope: OperatorScope): Promise<OperatorStateReader> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  async function scopedList(table: string, orderColumn = "created_at", limit?: number): Promise<OperatorRow[]> {
    let query = client.from(table).select("*").eq("tenant_id", tenantId).eq("property_id", propertyId).order(orderColumn, { ascending: false });
    if (limit !== undefined) query = query.limit(limit);
    const { data, error } = await query;
    if (error) throw new Error(`failed to read ${table}: ${String(error)}`);
    return data ?? [];
  }

  async function scopedOne(table: string, id: string): Promise<OperatorRow | null> {
    const { data, error } = await client
      .from(table)
      .select("*")
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .eq("property_id", propertyId)
      .maybeSingle();
    if (error) throw new Error(`failed to read ${table} row: ${String(error)}`);
    return data;
  }

  return {
    async state() {
      const [schedules, proposals, issues, events, deployments] = await Promise.all([
        scopedList("operator_schedules"),
        scopedList("fix_proposals"),
        scopedList("healing_issues"),
        scopedList("operator_events", "at", 100),
        scopedList("deployments"),
      ]);
      return {
        schedules: schedules.map(rowToSchedule),
        proposals: proposals.map(rowToProposal),
        issues: issues.map(rowToIssue),
        events: events.map(rowToEvent),
        deployments: deployments.map(rowToDeployment),
      };
    },

    async configureSchedule(input) {
      if (!input.targetUrl.trim()) {
        throw new OperatorStateError(400, "targetUrl is required");
      }
      try {
        const url = new URL(input.targetUrl.trim());
        if (!["http:", "https:"].includes(url.protocol)) throw new Error("bad protocol");
      } catch {
        throw new OperatorStateError(400, "targetUrl must be an http(s) URL");
      }
      if (!validCron(input.cron)) {
        throw new OperatorStateError(400, "cron must be a valid 5-field expression");
      }
      const requestedPolicy = input.autopilotPolicy ?? { enabled: false, maxRisk: "low" };
      if (typeof requestedPolicy.enabled !== "boolean" || !["low", "medium", "high"].includes(requestedPolicy.maxRisk)) {
        throw new OperatorStateError(400, "autopilotPolicy must be { enabled: boolean, maxRisk: low|medium|high }");
      }
      // Default stays off; opt-in is explicit in the request.
      const autopilot_policy = { enabled: requestedPolicy.enabled, maxRisk: requestedPolicy.maxRisk };
      const preset = input.preset?.trim() || "custom";
      const now = new Date().toISOString();
      const values: OperatorRow = {
        target_url: input.targetUrl.trim(),
        cron: input.cron.trim(),
        preset,
        enabled: input.enabled,
        autopilot_policy,
        updated_at: now,
      };

      const existing = input.scheduleId
        ? await scopedOne("operator_schedules", input.scheduleId)
        : (await scopedList("operator_schedules")).find((row) => str(row.preset) === preset) ?? null;
      if (input.scheduleId && !existing) {
        throw new OperatorStateError(404, "schedule not found");
      }

      const row = existing
        ? (
            await client
              .from("operator_schedules")
              .update(values)
              .eq("id", existing.id)
              .eq("tenant_id", tenantId)
              .eq("property_id", propertyId)
              .select()
              .single()
          ).data
        : (
            await client
              .from("operator_schedules")
              .insert({
                tenant_id: tenantId,
                property_id: propertyId,
                created_at: now,
                ...values,
              })
              .select()
              .single()
          ).data;
      if (!row) throw new Error("failed to persist schedule");
      return rowToSchedule(row);
    },

    async rollbackDeployment(input) {
      if (!input.deploymentId) throw new OperatorStateError(400, "deploymentId is required");
      const deployment = await scopedOne("deployments", input.deploymentId);
      if (!deployment) throw new OperatorStateError(404, "deployment not found");
      if (str(deployment.status) === "rolled_back") {
        return {
          deploymentId: String(deployment.id),
          snapshotId: typeof deployment.snapshot_id === "string" ? deployment.snapshot_id : null,
          targetUrl: str(deployment.cms_target),
          status: "rolled_back",
          deduplicated: true,
        };
      }
      const snapshotId = deployment.snapshot_id;
      if (typeof snapshotId !== "string" || !snapshotId) {
        throw new OperatorStateError(409, "deployment has no snapshot to restore");
      }
      const snapshot = await scopedOne("rollback_snapshots", snapshotId);
      if (!snapshot) throw new OperatorStateError(404, "snapshot not found");
      const targetUrl = str(snapshot.target_url || deployment.cms_target);
      const payload = (snapshot.snapshot ?? {}) as Record<string, unknown>;

      // Restore exactly what was stored. A failure must not be recorded as a rollback.
      await input.restore(targetUrl, payload);

      const at = input.at ?? new Date().toISOString();
      const { error } = await client
        .from("deployments")
        .update({ status: "rolled_back", updated_at: at })
        .eq("id", String(deployment.id))
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId);
      if (error) throw new Error(`failed to record rollback: ${String(error)}`);
      const { error: eventError } = await client.from("operator_events").insert({
        tenant_id: tenantId,
        property_id: propertyId,
        type: "rolled_back",
        level: "warning",
        message: `Operator rolled back deployment ${String(deployment.id)}`,
        actor: input.actor ?? "operator",
        target_url: targetUrl,
        at,
        data: { deploymentId: String(deployment.id), snapshotId, manual: true },
      });
      if (eventError) throw new Error(`failed to append rollback event: ${String(eventError)}`);

      return {
        deploymentId: String(deployment.id),
        snapshotId,
        targetUrl,
        status: "rolled_back",
        deduplicated: false,
      };
    },
  };
}
