/**
 * Self-Healing Ledger <-> Companion WordPress Plugin (`seo-studio-wp`) Sync.
 *
 * Closes the loop between `healing/` and `/wp-json/seo-studio/v1/*`:
 *   1. Validates JSON-LD (`healing/jsonld-linter.ts`) and `llms.txt`
 *      (`rules/geo/llms-txt.ts`) BEFORE sending any write.
 *   2. Signs every request using `seo-studio-wp`'s HMAC-SHA256 protocol
 *      (`X-SeoStudio-Key`, `X-SeoStudio-Timestamp`, `X-SeoStudio-Nonce`,
 *       `X-SeoStudio-Signature`).
 *   3. Records pre-deploy state in `RollbackStore` + the WP `revision_id` in
 *      `WpPatchLedger` for one-click rollback (`POST /seo-studio/v1/rollback`).
 */

import { createHmac, randomBytes } from "node:crypto";
import type { FetchLike } from "../cms/types.ts";
import { validateLlmsTxt } from "../rules/geo/llms-txt.ts";
import type { JsonLdNode } from "../rules/types.ts";
import { lintJsonLdNode } from "./jsonld-linter.ts";
import type { AsyncRollbackStore } from "./rollback-store.ts";
import type { HealingEventBus } from "./events.ts";

export interface WpPluginConnection {
  /** WordPress site origin, e.g. "https://blog.example.com". */
  siteUrl: string;
  /** Plugin API key identifier (`X-SeoStudio-Key`). */
  apiKey: string;
  /** Shared HMAC-SHA256 secret configured in `seo-studio-wp`. */
  apiSecret: string;
  /** Optional custom fetch / SSRF-safe transport. */
  fetchImpl?: FetchLike;
}

export type WpSyncPatchKind = "json_ld" | "metadata" | "llms_txt";
export type WpLedgerStatus = "applied" | "rolled_back" | "failed";

export interface WpPatchLedgerEntry {
  ledgerId: string;
  patchId: string;
  siteUrl: string;
  postId: number | null;
  kind: WpSyncPatchKind;
  wpRevisionId: number | null;
  rollbackRevisionId: number | null;
  rollbackSnapshotId: string | null;
  previousLlmsTxt: string | null;
  status: WpLedgerStatus;
  appliedAt: string;
  rolledBackAt: string | null;
  error?: string;
}

export interface WpPatchLedger {
  add(entry: WpPatchLedgerEntry): WpPatchLedgerEntry;
  get(ledgerId: string): WpPatchLedgerEntry | null;
  update(ledgerId: string, patch: Partial<WpPatchLedgerEntry>): WpPatchLedgerEntry | null;
  list(siteUrl?: string): WpPatchLedgerEntry[];
  size(): number;
}

let ledgerSeq = 0;

function nextLedgerId(): string {
  ledgerSeq += 1;
  return `wpled_${Date.now().toString(36)}${ledgerSeq.toString(36)}`;
}

export function createWpPatchLedger(initial: WpPatchLedgerEntry[] = []): WpPatchLedger {
  const entries = new Map<string, WpPatchLedgerEntry>();
  for (const item of initial) {
    entries.set(item.ledgerId, { ...item });
  }

  return {
    add(entry) {
      const copy = { ...entry };
      entries.set(copy.ledgerId, copy);
      return copy;
    },
    get(ledgerId) {
      const found = entries.get(ledgerId);
      return found ? { ...found } : null;
    },
    update(ledgerId, patch) {
      const existing = entries.get(ledgerId);
      if (!existing) return null;
      const updated = { ...existing, ...patch };
      entries.set(ledgerId, updated);
      return { ...updated };
    },
    list(siteUrl) {
      const all = Array.from(entries.values()).map((e) => ({ ...e }));
      return siteUrl ? all.filter((e) => e.siteUrl === siteUrl) : all;
    },
    size() {
      return entries.size;
    },
  };
}

/**
 * Compute HMAC-SHA256 headers matching `SeoStudioWp\Rest\SignatureVerifier`.
 */
export function buildWpSignedHeaders(params: {
  apiKey: string;
  apiSecret: string;
  rawBody: string;
  timestamp?: string;
  nonce?: string;
}): Record<string, string> {
  const timestamp = params.timestamp ?? String(Math.floor(Date.now() / 1000));
  const nonce = params.nonce ?? randomBytes(16).toString("hex");
  const signingString = `${params.apiKey}\n${timestamp}\n${nonce}\n${params.rawBody}`;
  const signature = createHmac("sha256", params.apiSecret).update(signingString, "utf8").digest("hex");

  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-SeoStudio-Key": params.apiKey,
    "X-SeoStudio-Timestamp": timestamp,
    "X-SeoStudio-Nonce": nonce,
    "X-SeoStudio-Signature": signature,
  };
}

export interface PushVerifiedWpPatchInput {
  connection: WpPluginConnection;
  patchId: string;
  targetUrl: string;
  source?: string;
  postId?: number;
  title?: string;
  metaDescription?: string;
  canonical?: string;
  jsonLd?: JsonLdNode;
  llmsTxt?: string;
  previousLlmsTxt?: string | null;
  ledger?: WpPatchLedger;
  rollbackStore?: AsyncRollbackStore;
  events?: HealingEventBus;
  now?: () => string;
}

export interface PushVerifiedWpPatchResult {
  ok: boolean;
  entry: WpPatchLedgerEntry;
  validationErrors: string[];
}

function wpEndpoint(siteUrl: string, route: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/wp-json/seo-studio/v1${route}`;
}

async function parseJsonSafe(response: Response): Promise<Record<string, unknown>> {
  try {
    const data = (await response.json()) as unknown;
    return typeof data === "object" && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Validate JSON-LD / `llms.txt` locally, snapshot pre-change state, and push
 * the patch over HMAC-SHA256 to `seo-studio-wp`.
 */
export async function pushVerifiedWpPatch(
  input: PushVerifiedWpPatchInput,
): Promise<PushVerifiedWpPatchResult> {
  const now = input.now ?? (() => new Date().toISOString());
  const timestampStr = now();
  const fetchImpl = input.connection.fetchImpl ?? fetch;
  const siteUrl = input.connection.siteUrl.replace(/\/+$/, "");
  const validationErrors: string[] = [];

  const isLlmsPatch = typeof input.llmsTxt === "string";
  const hasPostFields =
    input.title !== undefined ||
    input.metaDescription !== undefined ||
    input.canonical !== undefined ||
    input.jsonLd !== undefined;

  if (!isLlmsPatch && !hasPostFields) {
    validationErrors.push("Patch must include llmsTxt or at least one remediable post field.");
  }
  if (!isLlmsPatch && (!input.postId || input.postId < 1)) {
    validationErrors.push("postId (> 0) is required for WordPress post remediation.");
  }
  if (input.jsonLd) {
    const lint = lintJsonLdNode(input.jsonLd);
    if (!lint.valid) {
      for (const issue of lint.issues) {
        validationErrors.push(`JSON-LD invalid at ${issue.path}: ${issue.message}`);
      }
    }
  }
  if (isLlmsPatch) {
    const llmsCheck = validateLlmsTxt({
      url: `${siteUrl}/llms.txt`,
      statusCode: 200,
      text: input.llmsTxt,
    });
    const failedChecks = llmsCheck.checks.filter((c) => !c.pass);
    if (failedChecks.length > 0) {
      for (const check of failedChecks) {
        validationErrors.push(`llms.txt check failed (${check.label}): ${check.detail}`);
      }
    }
  }

  const kind: WpSyncPatchKind = isLlmsPatch
    ? "llms_txt"
    : input.jsonLd
      ? "json_ld"
      : "metadata";

  if (validationErrors.length > 0) {
    const failedEntry: WpPatchLedgerEntry = {
      ledgerId: nextLedgerId(),
      patchId: input.patchId,
      siteUrl,
      postId: input.postId ?? null,
      kind,
      wpRevisionId: null,
      rollbackRevisionId: null,
      rollbackSnapshotId: null,
      previousLlmsTxt: input.previousLlmsTxt ?? null,
      status: "failed",
      appliedAt: timestampStr,
      rolledBackAt: null,
      error: validationErrors.join("; "),
    };
    input.ledger?.add(failedEntry);
    return { ok: false, entry: failedEntry, validationErrors };
  }

  let rollbackSnapshotId: string | null = null;
  if (input.rollbackStore) {
    const snapshotRecord = await input.rollbackStore.record({
      patchId: input.patchId,
      targetUrl: input.targetUrl,
      platform: "wordpress",
      snapshot: isLlmsPatch
        ? { llms_txt: input.previousLlmsTxt ?? null }
        : {
            post_id: input.postId,
            title: input.title ?? null,
            meta_description: input.metaDescription ?? null,
            canonical: input.canonical ?? null,
            json_ld: input.jsonLd ?? null,
          },
      reason: "pre-wp-sync snapshot",
      now: timestampStr,
    });
    rollbackSnapshotId = snapshotRecord.id;
  }

  const payload: Record<string, unknown> = isLlmsPatch
    ? { llms_txt: input.llmsTxt, source: input.source ?? "healing" }
    : {
        post_id: input.postId,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.metaDescription !== undefined ? { meta_description: input.metaDescription } : {}),
        ...(input.canonical !== undefined ? { canonical: input.canonical } : {}),
        ...(input.jsonLd !== undefined ? { json_ld: input.jsonLd } : {}),
        source: input.source ?? "healing",
      };

  const rawBody = JSON.stringify(payload);
  const headers = buildWpSignedHeaders({
    apiKey: input.connection.apiKey,
    apiSecret: input.connection.apiSecret,
    rawBody,
  });

  const route = isLlmsPatch ? "/llms-txt" : "/remediate";
  const response = await fetchImpl(wpEndpoint(siteUrl, route), {
    method: "POST",
    headers,
    body: rawBody,
  });

  const data = await parseJsonSafe(response);
  if (!response.ok) {
    const message =
      response.status === 404 && isLlmsPatch
        ? "llms_txt_endpoint_unavailable: companion plugin does not expose /seo-studio/v1/llms-txt"
        : typeof data.message === "string"
          ? data.message
          : `WordPress plugin sync failed with HTTP ${response.status}`;
    const failedEntry: WpPatchLedgerEntry = {
      ledgerId: nextLedgerId(),
      patchId: input.patchId,
      siteUrl,
      postId: input.postId ?? null,
      kind,
      wpRevisionId: null,
      rollbackRevisionId: null,
      rollbackSnapshotId,
      previousLlmsTxt: input.previousLlmsTxt ?? null,
      status: "failed",
      appliedAt: timestampStr,
      rolledBackAt: null,
      error: message,
    };
    input.ledger?.add(failedEntry);
    await input.events?.emit({
      type: "alert",
      message,
      patchId: input.patchId,
      targetUrl: input.targetUrl,
      level: "error",
    });
    return { ok: false, entry: failedEntry, validationErrors: [message] };
  }

  const wpRevisionId = typeof data.revision_id === "number" ? data.revision_id : null;
  const appliedEntry: WpPatchLedgerEntry = {
    ledgerId: nextLedgerId(),
    patchId: input.patchId,
    siteUrl,
    postId: input.postId ?? null,
    kind,
    wpRevisionId,
    rollbackRevisionId: null,
    rollbackSnapshotId,
    previousLlmsTxt: input.previousLlmsTxt ?? null,
    status: "applied",
    appliedAt: timestampStr,
    rolledBackAt: null,
  };
  input.ledger?.add(appliedEntry);
  await input.events?.emit({
    type: "deployed",
    message: `Synced ${kind} patch to WordPress (${wpRevisionId ? `revision ${wpRevisionId}` : "ok"})`,
    patchId: input.patchId,
    targetUrl: input.targetUrl,
  });

  return { ok: true, entry: appliedEntry, validationErrors: [] };
}

export interface RollbackWpPatchInput {
  connection: WpPluginConnection;
  entry: WpPatchLedgerEntry;
  ledger?: WpPatchLedger;
  events?: HealingEventBus;
  now?: () => string;
}

export interface RollbackWpPatchResult {
  ok: boolean;
  entry: WpPatchLedgerEntry;
  error?: string;
}

/**
 * One-click rollback against `POST /wp-json/seo-studio/v1/rollback` (or
 * restoring `previousLlmsTxt` for `llms_txt` entries without a revision_id).
 */
export async function rollbackWpPatch(
  input: RollbackWpPatchInput,
): Promise<RollbackWpPatchResult> {
  const now = input.now ?? (() => new Date().toISOString());
  const rolledBackAt = now();
  const fetchImpl = input.connection.fetchImpl ?? fetch;
  const siteUrl = input.connection.siteUrl.replace(/\/+$/, "");

  let route = "/rollback";
  let payload: Record<string, unknown>;

  if (input.entry.wpRevisionId && input.entry.wpRevisionId > 0) {
    payload = { revision_id: input.entry.wpRevisionId };
  } else if (input.entry.kind === "llms_txt" && input.entry.previousLlmsTxt !== null) {
    route = "/llms-txt";
    payload = { llms_txt: input.entry.previousLlmsTxt, source: "rollback" };
  } else {
    const error = "Cannot roll back entry: missing wpRevisionId and previousLlmsTxt.";
    return { ok: false, entry: input.entry, error };
  }

  const rawBody = JSON.stringify(payload);
  const headers = buildWpSignedHeaders({
    apiKey: input.connection.apiKey,
    apiSecret: input.connection.apiSecret,
    rawBody,
  });

  const response = await fetchImpl(wpEndpoint(siteUrl, route), {
    method: "POST",
    headers,
    body: rawBody,
  });
  const data = await parseJsonSafe(response);

  if (!response.ok) {
    const error =
      typeof data.message === "string"
        ? data.message
        : `WordPress rollback failed with HTTP ${response.status}`;
    return { ok: false, entry: input.entry, error };
  }

  const rollbackRevisionId =
    typeof data.rollback_revision === "number" ? data.rollback_revision : null;
  const updated: WpPatchLedgerEntry = {
    ...input.entry,
    status: "rolled_back",
    rollbackRevisionId,
    rolledBackAt,
  };
  input.ledger?.update(input.entry.ledgerId, updated);
  await input.events?.emit({
    type: "rolled_back",
    message: `Rolled back WordPress patch ${input.entry.patchId} (revision ${input.entry.wpRevisionId ?? "llms"})`,
    patchId: input.entry.patchId,
    targetUrl: input.entry.siteUrl,
  });

  return { ok: true, entry: updated };
}
