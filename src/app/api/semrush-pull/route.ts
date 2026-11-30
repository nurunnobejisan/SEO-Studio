import { NextResponse } from "next/server";
import { z } from "zod";
import { BUCKETS } from "@/lib/engine/bucket";
import { ingestParsedFiles } from "@/lib/engine/ingest";
import type { ParsedFile, ParsedRow } from "@/lib/engine/parse";
import { propertySchema, rulesOverrideSchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;

const bodySchema = z.object({
  property: propertySchema,
  bucketIds: z.array(z.string()).optional(),
  /** Semrush CSV/TSV export text supplied by the operator (no hosted pull). */
  csv: z.string().optional(),
  rules: rulesOverrideSchema,
});

function parseSemrushTsv(text: string, groupName: string): ParsedRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(";").map((h) => h.trim().toLowerCase());
  const phIdx = headers.findIndex((h) => h.includes("keyword") || h === "ph");
  const nqIdx = headers.findIndex((h) => h.includes("search volume") || h === "nq");
  const kdIdx = headers.findIndex((h) => h.includes("difficulty") || h === "kd");
  const cpIdx = headers.findIndex((h) => h.includes("cpc") || h === "cp");
  if (phIdx === -1 || nqIdx === -1) return [];

  return lines.slice(1).map((line) => {
    const cols = line.split(";");
    return {
      keyword: cols[phIdx] ?? "",
      volume: cols[nqIdx] ?? "0",
      kd: kdIdx !== -1 ? cols[kdIdx] : null,
      cpc: cpIdx !== -1 ? cols[cpIdx] : null,
      intent: null,
      group: groupName,
    };
  });
}

/**
 * Self-hosted Semrush-data contract (Phase 3):
 *
 * `POST /api/semrush-pull` with `{ property, rules, csv?, bucketIds? }`.
 * `csv` is the text of a Semrush CSV/TSV export (`;`-separated columns with
 * `Keyword` and `Search Volume` headers). When it is present the rows are
 * parsed and ingested locally via `ingestParsedFiles`. When absent the route
 * reports unavailable (`503`) and directs the operator to upload the export
 * file through the normal file-import path. No hosted Semrush API request is
 * made and `SEMRUSH_API_KEY` is never read.
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400, headers: NO_STORE },
    );
  }

  const { property, bucketIds, rules, csv } = parsed.data;
  if (!csv?.trim()) {
    return NextResponse.json(
      {
        error:
          "Hosted Semrush API pulls are disabled. Upload a Semrush CSV/XLSX export through the file-import path, or POST its CSV text here as `csv`.",
      },
      { status: 503, headers: NO_STORE },
    );
  }

  const selectedBuckets = bucketIds?.length
    ? BUCKETS.filter((b) => bucketIds.includes(b.id))
    : BUCKETS.slice(0, 12);

  const parsedFiles: ParsedFile[] = selectedBuckets
    .map((bucket): ParsedFile | null => {
      const rows = parseSemrushTsv(csv, bucket.name);
      if (rows.length === 0) return null;
      return {
        fileName: `semrush-import-${bucket.id}.csv`,
        rows,
        sourceGroup: bucket.name,
        usedGroupColumn: true,
      };
    })
    .filter((file): file is ParsedFile => file !== null);

  if (parsedFiles.length === 0) {
    return NextResponse.json(
      { error: "The supplied CSV contained no recognizable Semrush keyword rows." },
      { status: 422, headers: NO_STORE },
    );
  }

  return NextResponse.json(ingestParsedFiles(parsedFiles, property, rules), { headers: NO_STORE });
}
