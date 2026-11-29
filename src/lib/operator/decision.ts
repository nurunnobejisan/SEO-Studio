/**
 * Operator approval decisions (WS1 PR 1c).
 *
 * A request-scoped path: the principal's organization is mapped through
 * `client_members` to a `public.clients.id`, the property is verified to belong
 * to that client, and the proposal is read through the tenant-scoped durable
 * queue. Nothing in the request body can choose a tenant or property.
 */

import "server-only";
import { createSupabaseApprovalQueue, type OperatorSupabaseClient } from "../../../healing/supabase-adapters.ts";
import type { ApprovalRequest } from "../../../healing/types.ts";
import type { Principal } from "../../../platform/index.ts";
import { getSupabase, isSupabaseConfigured } from "../supabase.ts";
import {
  createSupabaseDecisionSink,
  type OperatorDecision,
  type OperatorDecisionSink,
} from "./learning.ts";

export interface OperatorDecisionDeps {
  client: OperatorSupabaseClient;
  /** Test seam; production builds the Supabase sink from the same client. */
  sink?: OperatorDecisionSink;
}

export class OperatorDecisionError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "OperatorDecisionError";
  }
}

/** `organizationId` → client id, with an explicit property ownership check. */
export async function resolveOperatorScope(
  client: OperatorSupabaseClient,
  principal: Principal,
  propertyId: string,
): Promise<{ tenantId: string; propertyId: string } | null> {
  const organizationId = principal.organizationId;
  if (!organizationId || !propertyId) return null;

  const { data: property, error: propertyError } = await client
    .from("properties")
    .select("id, client_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (propertyError || !property) return null;
  const tenantId = String(property.client_id);

  const { data: membership, error: memberError } = await client
    .from("client_members")
    .select("client_id")
    .eq("organization_id", organizationId)
    .eq("client_id", tenantId)
    .maybeSingle();
  if (memberError || !membership) return null;
  return { tenantId, propertyId };
}

export interface DecideProposalInput {
  proposalId: string;
  propertyId: string;
  decision: "approved" | OperatorDecision;
  note?: string;
  editedDiff?: unknown;
  at?: string;
}

export interface DecideProposalResult {
  approval: ApprovalRequest;
  /** Present only for reject/edit: the one raw training triple captured. */
  trainingTripleId?: string;
  deduplicated?: boolean;
}

/** Apply a human decision and capture exactly one learning triple on reject/edit. */
export async function decideOperatorProposal(
  deps: OperatorDecisionDeps,
  principal: Principal,
  input: DecideProposalInput,
): Promise<DecideProposalResult> {
  const scope = await resolveOperatorScope(deps.client, principal, input.propertyId);
  if (!scope) {
    // 404 (not 403-with-data) so a foreign tenant cannot probe ids.
    throw new OperatorDecisionError(404, "proposal not found");
  }

  const queue = await createSupabaseApprovalQueue({ client: deps.client, ...scope });
  const approval = await queue.get(input.proposalId);
  if (!approval) throw new OperatorDecisionError(404, "proposal not found");
  if (approval.status !== "pending") {
    throw new OperatorDecisionError(409, `proposal is already ${approval.status}`);
  }

  const at = input.at ?? new Date().toISOString();
  const updated = await queue.decide(
    input.proposalId,
    input.decision,
    input.note,
    at,
    input.editedDiff,
  );
  if (!updated) throw new OperatorDecisionError(404, "proposal not found");

  if (input.decision === "approved") {
    // Approval is recorded first; deployment is a separate, audited call.
    return { approval: updated };
  }

  const sink = deps.sink ?? (await createSupabaseDecisionSink({ client: deps.client, ...scope }));
  const captured = await sink.capture({
    scope,
    approval: updated,
    decision: input.decision,
    note: input.note,
    editedDiff: input.editedDiff,
    at,
  });
  return { approval: updated, trainingTripleId: captured.id, deduplicated: captured.deduplicated };
}

let depsOverride: OperatorDecisionDeps | null = null;

export function getOperatorDecisionDeps(): OperatorDecisionDeps {
  if (depsOverride) return depsOverride;
  if (!isSupabaseConfigured()) {
    throw new Error("operator decisions require Supabase (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  }
  return { client: getSupabase() as unknown as OperatorSupabaseClient };
}

/** Test seam: replace the deps for the lifetime of a test. */
export function setOperatorDecisionDepsForTests(deps: OperatorDecisionDeps | null): void {
  depsOverride = deps;
}
