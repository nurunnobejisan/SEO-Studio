#!/usr/bin/env tsx
/**
 * Operator-only promotion helper for Golden v2 (WS3 PR 3a).
 *
 * This script never decides which cases are good. It takes an explicit
 * operator id, an explicit list of approved candidate ids, and an explicit
 * note per case. It refuses to run without `--confirm`, and refuses to touch a
 * non-empty output file unless `--force` is also passed.
 *
 * No AI call, no held-out data generation, and no automatic promotion.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MlGoldenCaseSchema } from "../schemas/ml-example.ts";

const ROOT = process.cwd();
const DEFAULT_CANDIDATES_PATH = path.join(ROOT, "data/build/golden-v2-candidates.jsonl");
const DEFAULT_CASES_PATH = path.join(ROOT, "ml/eval/golden_v2/cases.jsonl");

export interface PromoteGoldenV2Options {
  candidatesPath?: string;
  outputPath?: string;
  operator: string;
  approvedIds: string[];
  notes: Record<string, string>;
  reviewedAt: string;
  confirm: boolean;
  force?: boolean;
}

function readCandidateLines(candidatesPath: string): Array<Record<string, unknown>> {
  if (!existsSync(candidatesPath)) {
    throw new Error(`candidate file not found: ${candidatesPath}`);
  }
  return readFileSync(candidatesPath, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/**
 * Build the reviewed rows only. All review metadata comes from the operator's
 * explicit arguments; candidate values are otherwise preserved verbatim.
 */
export function buildPromotedCases(opts: PromoteGoldenV2Options): string[] {
  if (!opts.confirm) {
    throw new Error("refusing to promote without --confirm");
  }
  if (!opts.operator.trim()) {
    throw new Error("--operator is required");
  }
  if (opts.approvedIds.length === 0) {
    throw new Error("at least one --approved-id is required");
  }
  if (new Set(opts.approvedIds).size !== opts.approvedIds.length) {
    throw new Error("--approved-id values must be unique");
  }
  if (!opts.reviewedAt.trim()) {
    throw new Error("reviewedAt is required");
  }

  const candidates = readCandidateLines(opts.candidatesPath ?? DEFAULT_CANDIDATES_PATH);
  const byId = new Map(candidates.map((row) => [String(row.id), row]));
  const promoted: string[] = [];

  for (const id of opts.approvedIds) {
    const candidate = byId.get(id);
    if (!candidate) {
      throw new Error(`approved id ${id} was not found in the candidate queue`);
    }
    if (candidate.humanReviewed !== false) {
      throw new Error(`candidate ${id} is not unreviewed; refusing to overwrite review state`);
    }
    if (candidate.reviewStatus !== "pending_human_review") {
      throw new Error(`candidate ${id} is not pending_human_review`);
    }
    if (candidate.reviewedBy || candidate.reviewedAt) {
      throw new Error(`candidate ${id} already carries review metadata`);
    }

    const note = opts.notes[id];
    if (typeof note !== "string" || note.trim().length < 10) {
      throw new Error(`a specific review note (>= 10 chars) is required for ${id}`);
    }

    const parsed = MlGoldenCaseSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new Error(`candidate ${id} is schema-invalid: ${parsed.error.issues[0]?.message ?? "invalid"}`);
    }
    const row = {
      ...parsed.data,
      note: note.trim(),
      humanReviewed: true,
      reviewedBy: opts.operator.trim(),
      reviewedAt: opts.reviewedAt.trim(),
      reviewStatus: "approved" as const,
    };
    const check = MlGoldenCaseSchema.safeParse(row);
    if (!check.success) {
      throw new Error(`promoted row ${id} is schema-invalid: ${check.error.issues[0]?.message ?? "invalid"}`);
    }
    promoted.push(JSON.stringify(row));
  }

  return promoted;
}

export function promoteGoldenV2(opts: PromoteGoldenV2Options): {
  outputPath: string;
  rows: string[];
  overwrote: boolean;
} {
  const outputPath = opts.outputPath ?? DEFAULT_CASES_PATH;
  const existed = existsSync(outputPath) && readFileSync(outputPath, "utf8").trim().length > 0;
  if (existed && !opts.force) {
    throw new Error(`${outputPath} is not empty; pass --force only when replacing it intentionally`);
  }
  const rows = buildPromotedCases(opts);
  writeFileSync(outputPath, `${rows.join("\n")}\n`, "utf8");
  return { outputPath, rows, overwrote: existed };
}

function parseArgs(argv: string[]): PromoteGoldenV2Options & { force: boolean } {
  const opts = {
    operator: "",
    approvedIds: [] as string[],
    notes: {} as Record<string, string>,
    reviewedAt: new Date().toISOString(),
    confirm: false,
    force: false,
    candidatesPath: DEFAULT_CANDIDATES_PATH,
    outputPath: DEFAULT_CASES_PATH,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--operator" && next) opts.operator = argv[++i]!;
    if (arg === "--approved-id" && next) opts.approvedIds.push(argv[++i]!);
    if (arg === "--reviewed-at" && next) opts.reviewedAt = argv[++i]!;
    if (arg === "--candidates" && next) opts.candidatesPath = path.resolve(argv[++i]!);
    if (arg === "--out" && next) opts.outputPath = path.resolve(argv[++i]!);
    if (arg === "--notes" && next) {
      opts.notes = JSON.parse(readFileSync(path.resolve(argv[++i]!), "utf8")) as Record<string, string>;
    }
    if (arg === "--force") opts.force = true;
    if (arg === "--confirm") opts.confirm = true;
  }

  return opts;
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  const result = promoteGoldenV2(opts);
  console.log(
    `Promoted ${result.rows.length} explicitly approved case(s) to ${path.relative(ROOT, result.outputPath)}${result.overwrote ? " (replaced existing file)" : ""}.`,
  );
  console.log("Run `npm run ml:golden-v2:strict` before any model or serving change.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`golden v2 promotion refused: ${(err as Error).message}`);
    process.exit(1);
  }
}
