/**
 * WS1 operator row types — mirrors `supabase/migrations/0006_operator_v4.sql`.
 *
 * Every row carries both tenant_id and property_id. `TenantScope` is built from
 * a verified Principal.organizationId (see scope.ts) and is passed explicitly to
 * every repository call; RLS is a second, independent barrier.
 */

export interface TenantScope {
  /** public.clients.id, mapped from Principal.organizationId. */
  tenantId: string;
  /** public.properties.id. */
  propertyId: string;
  /** Property's canonical base URL; present on schedules for convenience. */
  targetUrl: string;
}

export interface OperatorScheduleRow {
  id: string;
  tenantId: string;
  propertyId: string;
  targetUrl: string;
  cron: string;
  preset: string | null;
  enabled: boolean;
  autopilotPolicy: { enabled: boolean; maxRisk: "low" | "medium" | "high" };
  lastRunAt: string | null;
  leaseOwner: string | null;
  leaseUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export type OperatorRunStatus =
  | "queued"
  | "scanning"
  | "triaging"
  | "drafting"
  | "awaiting_approval"
  | "deploying"
  | "verifying"
  | "measuring"
  | "completed"
  | "failed";

export interface OperatorRunRow {
  id: string;
  tenantId: string;
  propertyId: string;
  scheduleId: string | null;
  batchId: string;
  idempotencyKey: string;
  status: OperatorRunStatus;
  stage: string | null;
  cursor: Record<string, unknown>;
  leaseOwner: string | null;
  leaseUntil: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HealingIssueRow {
  id: string;
  tenantId: string;
  propertyId: string;
  runId: string | null;
  issueKey: string;
  category: string;
  risk: "low" | "medium" | "high";
  status: "open" | "fixed" | "reopened" | "dismissed";
  evidence: Record<string, unknown>;
  firstSeenAt: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FixProposalRow {
  id: string;
  tenantId: string;
  propertyId: string;
  runId: string | null;
  issueId: string | null;
  patchId: string;
  diff: unknown[];
  risk: "low" | "medium" | "high";
  rationale: string;
  evidenceUrls: string[];
  status: "draft" | "pending" | "approved" | "rejected" | "edited";
  humanEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ApprovalDecision =
  | "pending"
  | "approved"
  | "rejected"
  | "edited"
  | "auto_approved";

export interface ApprovalRow {
  id: string;
  tenantId: string;
  propertyId: string;
  proposalId: string;
  decision: ApprovalDecision;
  decidedBy: string | null;
  decidedAt: string | null;
  comment: string | null;
  editedDiff: unknown[] | null;
  policySnapshot: { enabled: boolean; maxRisk: "low" | "medium" | "high" } | null;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotRow {
  id: string;
  tenantId: string;
  propertyId: string;
  patchId: string;
  targetUrl: string;
  platform: string;
  version: number;
  snapshot: Record<string, unknown>;
  reason: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentRow {
  id: string;
  tenantId: string;
  propertyId: string;
  approvalId: string | null;
  cmsTarget: string;
  snapshotId: string | null;
  status: "queued" | "deployed" | "failed" | "rolled_back";
  applied: number;
  errors: unknown[];
  idempotencyKey: string;
  deployedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutcomeLinkRow {
  id: string;
  tenantId: string;
  propertyId: string;
  deploymentId: string;
  changeId: string;
  outcomeId: string | null;
  beforeWindow: Record<string, unknown>;
  afterWindow: Record<string, unknown>;
  measuredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OperatorEventRow {
  id: string;
  tenantId: string;
  propertyId: string;
  runId: string | null;
  type: string;
  level: "info" | "warning" | "error";
  message: string;
  actor: string | null;
  at: string;
  data: Record<string, unknown>;
  createdAt: string;
}
