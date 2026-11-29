#!/usr/bin/env tsx
/**
 * Validate ml/eval/golden_v2/cases.jsonl without modifying the frozen 52-case set.
 *
 * Checks:
 *   - Every row matches MlGoldenCaseSchema and declares humanReviewed === true
 *   - Source is present in ml/sources.yaml with matching licence (eval-eligible)
 *   - Zero host / domainHash overlap with training hosts (--train-file)
 *   - Zero host / domainHash overlap with the frozen golden v1 evaluation set
 *   - Coverage targets: >= 75 schema_generation and >= 75 metadata_generation
 *     (enforced strictly by default / `--strict`; use `--allow-partial` during collection)
 *   - `--strict` additionally requires an explicit, readable train file so a
 *     missing exclusion list can never silently pass promotion
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { MlGoldenCaseSchema, type MlTask } from "../schemas/ml-example.ts";
import { gateOutput } from "../src/core/ai/output-gates.ts";
import { generateBnMetadata } from "../src/core/i18n-seo/localized.ts";

export const GOLDEN_V2_TARGET_PER_TASK = 75;
export const GOLDEN_V2_TASKS = ["schema_generation", "metadata_generation"] as const;
export const GOLDEN_BN_CANDIDATE_TARGET = 30;
export const GOLDEN_BN_CANDIDATE_TASKS = ["metadata_generation_bn"] as const;
export const GOLDEN_BN_CANDIDATES_PATH = path.join(
  process.cwd(),
  "ml/eval/golden_v2/bn/cases.jsonl"
);

const ROOT = process.cwd();
const DEFAULT_V2_PATH = path.join(ROOT, "ml/eval/golden_v2/cases.jsonl");
const DEFAULT_TRAIN_PATH = path.join(ROOT, "data/build/sft-v2.jsonl");
const DEFAULT_GOLDEN_V1_PATH = path.join(ROOT, "ml/eval/golden/cases.jsonl");
const SOURCES_YAML = fileURLToPath(new URL("../ml/sources.yaml", import.meta.url));

export interface GoldenV2CheckOptions {
  casesPath?: string;
  trainFilePath?: string;
  goldenV1Path?: string;
  allowPartial?: boolean;
  targetPerTask?: number;
  /** Strict promotion must fail closed when the train exclusion file is absent. */
  requireTrainFile?: boolean;
  /**
   * `bn_candidates` validates the unreviewed BN review queue; `bn_promoted`
   * is the operator-only gate run after at least 30 rows are signed off.
   */
  mode?: "promoted" | "bn_candidates" | "bn_promoted";
}

export interface GoldenV2CheckResult {
  ok: boolean;
  totalRows: number;
  counts: Record<string, number>;
  errors: string[];
  warnings: string[];
}

export function extractHostKey(urlOrHost: string | undefined): string {
  const raw = (urlOrHost ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw.includes("://") ? raw : `https://${raw}`);
    let host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (host.startsWith("www.")) host = host.slice(4);
    const parts = host.split(".").filter(Boolean);
    if (parts.length <= 2) return parts.join(".");
    return parts.slice(-2).join(".");
  } catch {
    return "";
  }
}

async function loadTrainExclusionKeys(
  trainFilePath: string | undefined,
  required: boolean,
): Promise<{
  hosts: Set<string>;
  domainHashes: Set<string>;
  errors: string[];
}> {
  const hosts = new Set<string>();
  const domainHashes = new Set<string>();
  const errors: string[] = [];
  if (!trainFilePath) {
    if (required) errors.push("train exclusion file was not provided (--train-file is required with --strict)");
    return { hosts, domainHashes, errors };
  }

  let raw = "";
  try {
    raw = await fs.readFile(trainFilePath, "utf8");
  } catch (err) {
    if (required) {
      errors.push(`cannot read train exclusion file ${trainFilePath}: ${(err as Error).message}`);
    }
    return { hosts, domainHashes, errors };
  }

  raw.split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const obj = JSON.parse(trimmed) as {
        split?: string;
        meta?: { split?: string; hostHash?: string; domainHash?: string };
        input?: { url?: string; domainHash?: string };
      };
      const split = obj.meta?.split ?? obj.split;
      if (split && split !== "train") return;
      if (obj.meta?.hostHash) domainHashes.add(obj.meta.hostHash.toLowerCase());
      if (obj.meta?.domainHash) domainHashes.add(obj.meta.domainHash.toLowerCase());
      if (obj.input?.domainHash) domainHashes.add(obj.input.domainHash.toLowerCase());
      const host = extractHostKey(obj.input?.url);
      if (host) hosts.add(host);
    } catch {
      // Partial CI can rely on train:validate; strict promotion cannot.
      if (required) errors.push(`malformed train exclusion line ${index + 1} in ${trainFilePath}`);
    }
  });
  return { hosts, domainHashes, errors };
}

/** Every row in the frozen v1 eval set is an exclusion, regardless of `split`. */
async function loadGoldenV1ExclusionKeys(
  goldenV1Path: string | undefined,
  required: boolean,
): Promise<{
  hosts: Set<string>;
  domainHashes: Set<string>;
  errors: string[];
}> {
  const hosts = new Set<string>();
  const domainHashes = new Set<string>();
  const errors: string[] = [];
  const filePath = goldenV1Path ?? DEFAULT_GOLDEN_V1_PATH;

  let raw = "";
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if (required) errors.push(`cannot read golden v1 exclusion file ${filePath}: ${(err as Error).message}`);
    return { hosts, domainHashes, errors };
  }

  raw.split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const obj = JSON.parse(trimmed) as {
        input?: { url?: string; domainHash?: string };
      };
      const host = extractHostKey(obj.input?.url);
      if (host) hosts.add(host);
      if (obj.input?.domainHash) domainHashes.add(obj.input.domainHash.toLowerCase());
    } catch {
      if (required) errors.push(`malformed golden v1 exclusion line ${index + 1} in ${filePath}`);
    }
  });
  return { hosts, domainHashes, errors };
}

export async function evaluateGoldenV2(
  opts: GoldenV2CheckOptions = {},
): Promise<GoldenV2CheckResult> {
  const mode = opts.mode ?? "promoted";
  const bnMode = mode === "bn_candidates" || mode === "bn_promoted";
  const casesPath =
    opts.casesPath ?? (bnMode ? GOLDEN_BN_CANDIDATES_PATH : DEFAULT_V2_PATH);
  const allowPartial = opts.allowPartial ?? false;
  const tasks: readonly MlTask[] = bnMode ? GOLDEN_BN_CANDIDATE_TASKS : GOLDEN_V2_TASKS;
  const targetPerTask =
    opts.targetPerTask ??
    (bnMode ? GOLDEN_BN_CANDIDATE_TARGET : GOLDEN_V2_TARGET_PER_TASK);
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts: Record<string, number> = Object.fromEntries(tasks.map((task) => [task, 0]));

  let raw = "";
  try {
    raw = await fs.readFile(casesPath, "utf8");
  } catch (err) {
    return {
      ok: false,
      totalRows: 0,
      counts,
      errors: [`cannot read ${casesPath}: ${(err as Error).message}`],
      warnings,
    };
  }

  const registryDoc = yaml.load(await fs.readFile(SOURCES_YAML, "utf8")) as {
    sources?: Array<{ id: string; use: string; licence?: string }>;
  };
  const registry = new Map((registryDoc.sources ?? []).map((s) => [s.id, s] as const));
  const { hosts: trainHosts, domainHashes: trainHashes, errors: trainErrors } =
    await loadTrainExclusionKeys(
      opts.trainFilePath ?? DEFAULT_TRAIN_PATH,
      opts.requireTrainFile ?? false,
    );
  errors.push(...trainErrors);
  const { hosts: v1Hosts, domainHashes: v1Hashes, errors: v1Errors } =
    await loadGoldenV1ExclusionKeys(opts.goldenV1Path, opts.requireTrainFile ?? false);
  errors.push(...v1Errors);

  const lines = raw.split("\n").filter((l) => l.trim().length > 0);
  const seenIds = new Set<string>();

  for (const [index, line] of lines.entries()) {
    const where = `${path.basename(casesPath)}:${index + 1}`;
    let parsedJson: Record<string, unknown>;
    try {
      parsedJson = JSON.parse(line) as Record<string, unknown>;
    } catch {
      errors.push(`${where}: invalid JSON`);
      continue;
    }

    const parsed = MlGoldenCaseSchema.safeParse(parsedJson);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push(
        `${where}: schema -> ${issue ? `${issue.path.join(".")}: ${issue.message}` : "invalid"}`,
      );
      continue;
    }

    const c = parsed.data;
    if (seenIds.has(c.id)) errors.push(`${where}: duplicate id ${c.id}`);
    seenIds.add(c.id);

    if (mode === "bn_candidates") {
      // The BN queue is deliberately unreviewed. No operator signature exists
      // in this repository, so we never fabricate `humanReviewed: true`.
      if (parsedJson.humanReviewed !== false) {
        errors.push(`${where}: BN candidates must stay humanReviewed: false until operator review`);
      }
      if (c.reviewStatus !== "pending_human_review") {
        errors.push(`${where}: BN candidates require reviewStatus=pending_human_review`);
      }
      if (c.reviewedBy) {
        errors.push(`${where}: unreviewed BN candidates must not declare reviewedBy`);
      }
    } else {
      // Promotion requires a full operator signature, not just a boolean.
      const label = mode === "bn_promoted" ? "promoted BN cases" : "golden v2";
      if (parsedJson.humanReviewed !== true || !c.reviewedBy) {
        errors.push(`${where}: ${label} require humanReviewed: true and reviewedBy (D-026)`);
      }
      if (!c.reviewedAt) {
        errors.push(`${where}: ${label} require reviewedAt`);
      }
      if (c.reviewStatus !== "approved") {
        errors.push(`${where}: ${label} require reviewStatus=approved`);
      }
    }

    const entry = registry.get(c.source);
    if (!entry) {
      errors.push(`${where}: unknown source ${c.source}`);
    } else if (entry.use === "avoid") {
      errors.push(`${where}: source ${c.source} has use=avoid`);
    } else if (entry.licence && c.licence.trim() !== entry.licence.trim()) {
      errors.push(`${where}: licence disagrees with ml/sources.yaml`);
    }

    if (c.synthetic && c.provenance === "measured") {
      errors.push(`${where}: synthetic row cannot claim provenance=measured`);
    }

    if (bnMode && c.task === "metadata_generation_bn") {
      const measured = c.input.measured as Record<string, unknown>;
      const optionalString = (value: unknown): string | null =>
        typeof value === "string" && value.trim() ? value.trim() : null;
      const facts = {
        propertyName: optionalString(measured.propertyName),
        city: optionalString(measured.city),
        title: optionalString(measured.title),
        description: optionalString(measured.description),
      };
      const language = c.input.language ?? "";
      const variant =
        language === "bn" ? "bn" : language === "bn-Latn" ? "banglish" : null;
      if (!variant) {
        errors.push(`${where}: BN cases require input.language bn or bn-Latn`);
      } else {
        const expected = generateBnMetadata(facts, variant);
        const output =
          c.output && typeof c.output === "object" && !Array.isArray(c.output)
            ? (c.output as Record<string, unknown>)
            : {};
        const title = optionalString(output.title);
        const description = optionalString(output.description);
        if (!expected || title !== expected.title || description !== expected.description) {
          errors.push(`${where}: BN output is not the deterministic synthesis of its facts`);
        }
        const gate = gateOutput("metadata_generation_bn", JSON.stringify(c.output), {
          prompt: "",
          language,
        });
        for (const failure of gate.failures) errors.push(`${where}: BN gate -> ${failure}`);
      }
    }

    const host = extractHostKey(c.input.url);
    const dHash = c.input.domainHash.toLowerCase();
    if (host && trainHosts.has(host)) {
      errors.push(`${where}: host ${host} overlaps with training split`);
    }
    if (trainHashes.has(dHash)) {
      errors.push(`${where}: domainHash ${dHash} overlaps with training split`);
    }
    if (host && v1Hosts.has(host)) {
      errors.push(`${where}: host ${host} overlaps with golden v1 evaluation set`);
    }
    if (v1Hashes.has(dHash)) {
      errors.push(`${where}: domainHash ${dHash} overlaps with golden v1 evaluation set`);
    }

    if (tasks.includes(c.task)) {
      counts[c.task] = (counts[c.task] ?? 0) + 1;
    }
  }

  for (const task of tasks) {
    const n = counts[task] ?? 0;
    if (n < targetPerTask) {
      const msg = `${task}: ${n}/${targetPerTask} human-reviewed cases`;
      if (allowPartial) warnings.push(`${msg} (allow-partial)`);
      else errors.push(`insufficient coverage for ${msg}`);
    }
  }

  return {
    ok: errors.length === 0,
    totalRows: lines.length,
    counts,
    errors,
    warnings,
  };
}

async function runCli(): Promise<void> {
  const argv = process.argv.slice(2);
  const allowPartial = argv.includes("--allow-partial") && !argv.includes("--strict");
  const mode: GoldenV2CheckOptions["mode"] = argv.includes("--bn-promoted")
    ? "bn_promoted"
    : argv.includes("--bn-candidates")
      ? "bn_candidates"
      : "promoted";
  const bnMode = mode !== "promoted";
  let casesPath = bnMode ? GOLDEN_BN_CANDIDATES_PATH : DEFAULT_V2_PATH;
  let trainFilePath = DEFAULT_TRAIN_PATH;
  let goldenV1Path = DEFAULT_GOLDEN_V1_PATH;

  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--cases" && argv[i + 1]) casesPath = path.resolve(argv[++i]!);
    if (argv[i] === "--train-file" && argv[i + 1]) trainFilePath = path.resolve(argv[++i]!);
    if (argv[i] === "--golden-v1" && argv[i + 1]) goldenV1Path = path.resolve(argv[++i]!);
  }

  const requireTrainFile = argv.includes("--strict") || mode === "bn_promoted";
  const res = await evaluateGoldenV2({
    casesPath,
    trainFilePath,
    goldenV1Path,
    allowPartial,
    mode,
    requireTrainFile,
  });
  const tasks: readonly MlTask[] = bnMode ? GOLDEN_BN_CANDIDATE_TASKS : GOLDEN_V2_TASKS;
  const target = bnMode ? GOLDEN_BN_CANDIDATE_TARGET : GOLDEN_V2_TARGET_PER_TASK;
  console.log(`golden v2 (${path.relative(ROOT, casesPath)}): ${res.totalRows} row(s)`);
  for (const task of tasks) {
    console.log(`  ${task.padEnd(22)} ${res.counts[task] ?? 0}/${target}`);
  }
  for (const w of res.warnings) console.warn(`  ⚠ ${w}`);
  if (!res.ok) {
    console.error(`\n❌ golden v2 check FAILED (${res.errors.length} issue(s)):`);
    for (const e of res.errors.slice(0, 40)) console.error(`   - ${e}`);
    process.exit(1);
  }
  console.log("\n✅ golden v2 check passed.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
