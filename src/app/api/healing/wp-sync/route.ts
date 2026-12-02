import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createRollbackStore,
  createWpPatchLedger,
  pushVerifiedWpPatch,
  rollbackWpPatch,
} from "../../../../../healing/index";
import type { JsonLdNode } from "../../../../../rules/types";
import { assertEgressAllowed, EgressBlockedError, safeFetch } from "@/lib/security/egress";
import { requireOperator } from "@/lib/security/operator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const sharedLedger = createWpPatchLedger();
const sharedRollbackStore = createRollbackStore();

const ConnectionSchema = z.object({
  siteUrl: z.string().url(),
  apiKey: z.string().min(1).max(256),
  apiSecret: z.string().min(1).max(512),
});

const PushSchema = z
  .object({
    action: z.literal("push"),
    connection: ConnectionSchema,
    patchId: z.string().min(1).max(128),
    targetUrl: z.string().url(),
    source: z.string().max(64).optional(),
    postId: z.number().int().positive().optional(),
    title: z.string().max(255).optional(),
    metaDescription: z.string().max(320).optional(),
    canonical: z.string().url().optional(),
    jsonLd: z.record(z.unknown()).optional(),
    llmsTxt: z.string().max(512_000).optional(),
    previousLlmsTxt: z.string().max(512_000).nullable().optional(),
  })
  .strict();

const RollbackSchema = z
  .object({
    action: z.literal("rollback"),
    connection: ConnectionSchema,
    ledgerId: z.string().min(1).max(128),
  })
  .strict();

const WpSyncRequestSchema = z.discriminatedUnion("action", [PushSchema, RollbackSchema]);

export async function GET(request: Request) {
  const auth = await requireOperator(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: { code: auth.code, message: auth.message } },
      { status: auth.status, headers: NO_STORE },
    );
  }
  const siteUrl = new URL(request.url).searchParams.get("siteUrl") ?? undefined;
  return NextResponse.json(
    { entries: sharedLedger.list(siteUrl), total: sharedLedger.size() },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  const auth = await requireOperator(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: { code: auth.code, message: auth.message } },
      { status: auth.status, headers: NO_STORE },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_json", message: "Request body must be valid JSON." } },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = WpSyncRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Invalid WordPress sync request.",
          issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 400, headers: NO_STORE },
    );
  }

  const data = parsed.data;
  let safeSiteUrl: string;
  try {
    safeSiteUrl = await assertEgressAllowed(data.connection.siteUrl);
  } catch (err) {
    const message = err instanceof EgressBlockedError ? err.message : "Blocked WordPress site URL.";
    return NextResponse.json(
      { error: { code: "egress_blocked", message } },
      { status: 400, headers: NO_STORE },
    );
  }

  const ssrfFetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const { response } = await safeFetch(url, init);
    return response;
  };

  if (data.action === "push") {
    const result = await pushVerifiedWpPatch({
      connection: {
        siteUrl: safeSiteUrl,
        apiKey: data.connection.apiKey,
        apiSecret: data.connection.apiSecret,
        fetchImpl: ssrfFetch,
      },
      patchId: data.patchId,
      targetUrl: data.targetUrl,
      source: data.source,
      postId: data.postId,
      title: data.title,
      metaDescription: data.metaDescription,
      canonical: data.canonical,
      jsonLd: data.jsonLd as JsonLdNode | undefined,
      llmsTxt: data.llmsTxt,
      previousLlmsTxt: data.previousLlmsTxt,
      ledger: sharedLedger,
      rollbackStore: sharedRollbackStore,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 422, headers: NO_STORE });
  }

  const entry = sharedLedger.get(data.ledgerId);
  if (!entry) {
    return NextResponse.json(
      { error: { code: "not_found", message: `No WP sync ledger entry "${data.ledgerId}".` } },
      { status: 404, headers: NO_STORE },
    );
  }

  const rollbackResult = await rollbackWpPatch({
    connection: {
      siteUrl: safeSiteUrl,
      apiKey: data.connection.apiKey,
      apiSecret: data.connection.apiSecret,
      fetchImpl: ssrfFetch,
    },
    entry,
    ledger: sharedLedger,
  });

  return NextResponse.json(rollbackResult, {
    status: rollbackResult.ok ? 200 : 502,
    headers: NO_STORE,
  });
}
