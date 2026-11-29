/**
 * Patch origin (v3 WP6).
 *
 * A patch produced by a model call is never auto-applied, at any risk tier.
 * It may only be deployed after an explicit, per-patch human approval recorded
 * by the trusted approval endpoint — never by a client-supplied flag, bulk
 * `approveAll`, or auto-pilot.
 */

import type { FixPatch, PatchMutation } from "./types.ts";

export type PatchOrigin = "model" | "deterministic" | "operator";

export interface PatchWithOrigin extends FixPatch {
  source?: PatchOrigin;
}

export const MODEL_PATCH_SOURCE: PatchOrigin = "model";

export function patchOrigin(patch: Pick<PatchWithOrigin, "source">): PatchOrigin {
  return patch.source ?? "deterministic";
}

export function isModelOriginPatch(patch: Pick<PatchWithOrigin, "source">): boolean {
  return patchOrigin(patch) === MODEL_PATCH_SOURCE;
}

/** True only when the trusted approval flow recorded per-patch human approval. */
export function hasExplicitHumanApproval(
  patch: Pick<PatchWithOrigin, "approvedByOperator">
): boolean {
  return patch.approvedByOperator === true;
}

/**
 * Auto-apply means no human is in the loop. A model-origin patch can never take
 * this path, even if it is low risk or an operator has previously approved a
 * different request.
 */
export function canAutoApplyMutation(
  mutation: Pick<PatchMutation, "action">,
  patch: Pick<PatchWithOrigin, "source">,
  options: { approveAll?: boolean; autoPilot?: boolean } = {}
): boolean {
  if (mutation.action === "manual_review" || isModelOriginPatch(patch)) {
    return false;
  }
  return Boolean(options.approveAll || options.autoPilot);
}

/**
 * Human-approved deployment of a model patch is allowed only via the explicit
 * approval path (`approveAll` after `approvedByOperator` was recorded).
 */
export function canDeployMutation(
  mutation: Pick<PatchMutation, "action">,
  patch: PatchWithOrigin,
  options: { approveAll?: boolean; autoPilot?: boolean } = {}
): boolean {
  if (mutation.action === "manual_review") {
    return false;
  }
  if (isModelOriginPatch(patch)) {
    return options.approveAll === true && hasExplicitHumanApproval(patch);
  }
  return Boolean(options.approveAll || options.autoPilot);
}

export function assertModelPatchApprovedForDeploy(
  patch: PatchWithOrigin,
  options: { approveAll?: boolean; autoPilot?: boolean } = {}
): void {
  if (
    isModelOriginPatch(patch) &&
    !(options.approveAll === true && hasExplicitHumanApproval(patch))
  ) {
    throw new Error(
      `model-origin patch ${patch.patchId} requires explicit per-patch human approval; ` +
        "auto-pilot and bulk approve-all are disabled for source: model"
    );
  }
}
