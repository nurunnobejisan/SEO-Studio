import { NextResponse } from "next/server";
import { z } from "zod";
import {
  EXTENDED_PACK_CATALOG,
  findAnyPack,
  getOptInAuditTemplates,
  runVerticalPackAudit,
  type VerticalAuditPackId,
} from "@/packs/vertical-audits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const VerticalAuditRequestSchema = z
  .object({
    packId: z.enum(["ecommerce", "saas", "local-business", "publisher", "real-estate"]),
    url: z
      .string()
      .trim()
      .min(1)
      .refine((v) => {
        try {
          const parsed = new URL(v);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      }, "url must be an absolute http(s) URL"),
    canonicalUrl: z.string().nullable().optional(),
    httpStatus: z.number().int().min(100).max(599).nullable().optional(),
    title: z.string().nullable().optional(),
    metaDescription: z.string().nullable().optional(),
    robotsMeta: z.string().nullable().optional(),
    bodyText: z.string().nullable().optional(),
    headings: z.array(z.string()).optional(),
    hasComparisonTable: z.boolean().optional(),
    jsonLdNodes: z.array(z.record(z.unknown())).optional(),
    hreflangAlternates: z.array(z.object({ lang: z.string(), href: z.string() })).optional(),
    renderedNap: z
      .object({
        name: z.string().nullable().optional(),
        address: z.string().nullable().optional(),
        telephone: z.string().nullable().optional(),
      })
      .optional(),
    llmsTxt: z
      .object({
        statusCode: z.number().int().nullable(),
        text: z.string().nullable().optional(),
        error: z.string().optional(),
      })
      .optional(),
    robotsTxt: z
      .object({
        statusCode: z.number().int().nullable(),
        text: z.string().nullable().optional(),
        error: z.string().optional(),
      })
      .optional(),
  })
  .strict();

export async function GET() {
  const templates = getOptInAuditTemplates();
  return NextResponse.json(
    {
      packs: EXTENDED_PACK_CATALOG.map((meta) => ({
        id: meta.id,
        name: meta.name,
        description: meta.description,
        registered: Boolean(findAnyPack(meta.id)),
        optInTemplateId: templates[meta.id]?.id ?? null,
      })),
    },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_json", message: "Request body must be valid JSON." } },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = VerticalAuditRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Invalid vertical pack audit payload.",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400, headers: NO_STORE },
    );
  }

  const { packId, ...input } = parsed.data;
  const result = runVerticalPackAudit(packId as VerticalAuditPackId, input);
  return NextResponse.json(result, { status: 200, headers: NO_STORE });
}
