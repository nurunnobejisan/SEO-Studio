/**
 * Operator "learn" path (WS1 PR 1c).
 *
 * A human rejection or edit of a fix proposal appends one raw, estimated
 * training triple. No training happens here: the tier stays `raw`,
 * `humanReviewed` is false, and export still requires the existing review gate
 * and 2,000-pair minimum (ADR-v4-00 §2.3).
 */

import "server-only";
import crypto from "node:crypto";
import {
  contentHash,
  deriveTripleProvenance,
  stripPii,
  type TrainingTriple,
} from "@/core/training/dataset";
import {
  assertOperatorScope,
  type OperatorScope,
  type OperatorSupabaseClient,
} from "../../../healing/supabase-adapters.ts";
import type { ApprovalRequest } from "../../../healing/types.ts";

export type OperatorDecision = "rejected" | "edited";

export interface OperatorDecisionTripleInput {
  scope: { tenantId: string; propertyId: string };
  approval: ApprovalRequest;
  decision: OperatorDecision;
  note?: string;
  editedDiff?: unknown;
  runId?: string;
  issueId?: string;
  at?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asUuid(value: string | undefined): string | null {
  return value && UUID.test(value) ? value : null;
}

/** Pure builder — PII-stripped, with provenance linking to the source decision. */
export function buildOperatorDecisionTriple(input: OperatorDecisionTripleInput): TrainingTriple {
  const at = input.at ?? new Date().toISOString();
  const audit = {
    proposal: {
      id: input.approval.id,
      patchId: input.approval.patchId,
      triage: input.approval.triage,
      diff: input.approval.diff,
      status: input.approval.status,
      reason: input.approval.reason,
    },
    decision: input.decision,
  };
  const expertFix = {
    status: input.decision,
    note: input.note ?? input.approval.reason,
    diff: input.editedDiff ?? input.approval.diff,
  };
  const cleanAudit = stripPii(audit);
  const cleanFix = stripPii(expertFix);
  const { pack, pageType } = deriveTripleProvenance(input.approval.targetUrl, {});

  return {
    id: crypto.randomUUID(),
    url: input.approval.targetUrl,
    audit: cleanAudit,
    expertFix: cleanFix,
    quality: "raw",
    capturedAt: at,
    contentHash: contentHash(cleanAudit, cleanFix),
    consent: true,
    tenantId: input.scope.tenantId,
    propertyId: input.scope.propertyId,
    humanReviewed: false,
    source: "operator",
    decision: input.decision,
    runId: input.runId,
    proposalId: input.approval.id,
    issueId: input.issueId,
    // The patch was AI-synthesized and only the human decision is measured;
    // the proposed fields are estimates, never invented facts.
    provenance: "estimated",
    pack,
    pageType,
  };
}

export interface DecisionCaptureResult {
  id: string;
  deduplicated: boolean;
  triple: TrainingTriple;
}

export interface OperatorDecisionSink {
  capture(input: OperatorDecisionTripleInput): Promise<DecisionCaptureResult>;
}

/**
 * Durable sink backed by `training_triples`. The DB unique constraint on
 * `(tenant_id, property_id, proposal_id, decision)` is the final guard against
 * duplicate captures when two requests race.
 */
export async function createSupabaseDecisionSink(scope: OperatorScope): Promise<OperatorDecisionSink> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;

  return {
    async capture(input) {
      const triple = buildOperatorDecisionTriple({ ...input, scope: { tenantId, propertyId } });
      const idempotencyKey = `${triple.proposalId ?? ""}:${triple.decision ?? ""}`;
      const { data: existing, error: readError } = await client
        .from("training_triples")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (readError) {
        throw new Error(`failed to read operator training triple: ${String(readError)}`);
      }
      if (existing) {
        return { id: String(existing.id), deduplicated: true, triple };
      }

      const { data, error } = await client
        .from("training_triples")
        .insert({
          tenant_id: tenantId,
          property_id: propertyId,
          run_id: asUuid(triple.runId),
          proposal_id: asUuid(triple.proposalId),
          issue_id: asUuid(triple.issueId),
          idempotency_key: idempotencyKey,
          source: "operator",
          decision: triple.decision,
          url: triple.url,
          audit: triple.audit,
          expert_fix: triple.expertFix,
          quality: triple.quality,
          provenance: triple.provenance,
          consent: triple.consent,
          human_reviewed: triple.humanReviewed,
          content_hash: triple.contentHash,
          pack: triple.pack,
          page_type: triple.pageType,
          captured_at: triple.capturedAt,
        })
        .select()
        .single();
      if (error || !data) {
        throw new Error(`failed to append operator training triple: ${String(error)}`);
      }
      return { id: String(data.id), deduplicated: false, triple };
    },
  };
}

/** Test seam: a sink that keeps triples in memory (no Supabase needed). */
export function createMemoryDecisionSink(): OperatorDecisionSink & { triples: TrainingTriple[] } {
  const triples: TrainingTriple[] = [];
  return {
    triples,
    async capture(input) {
      const triple = buildOperatorDecisionTriple(input);
      const existing = triples.find(
        (item) =>
          item.tenantId === triple.tenantId &&
          item.propertyId === triple.propertyId &&
          item.proposalId === triple.proposalId &&
          item.decision === triple.decision,
      );
      if (existing) return { id: existing.id, deduplicated: true, triple: existing };
      triples.push(triple);
      return { id: triple.id, deduplicated: false, triple };
    },
  };
}

/** Structural alias for wiring tests that supply a fake client. */
export type OperatorDecisionClient = OperatorSupabaseClient;
