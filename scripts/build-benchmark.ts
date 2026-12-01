#!/usr/bin/env tsx
/**
 * WS4 Public Benchmark Builder & Verification Gate (`benchmark/`).
 *
 * Reads the frozen v1 golden set (`ml/eval/golden/cases.jsonl`) WITHOUT
 * modifying it, excludes all `commoncrawl` rows and all client matches
 * against `src/data/trained-properties.json`, and partitions surviving
 * rows strictly by redistributable licence:
 *   - benchmark/cases.own.jsonl       (Own / CC0)
 *   - benchmark/cases.cc-by-4.jsonl   (CC BY 4.0, attribution required)
 *   - benchmark/cases.cc-by-sa-3.jsonl (CC BY-SA 3.0, strictly isolated)
 *
 * Usage:
 *   npx tsx scripts/build-benchmark.ts            # build benchmark/ artifacts
 *   npx tsx scripts/build-benchmark.ts --check    # fail CI on any violation
 *   npx tsx scripts/build-benchmark.ts --check --strict-reviewed  # require humanReviewed: true
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import yaml from "js-yaml";
import {
  normalizePropertyName,
  normalizePropertyUrl,
  type TrainedPropertyRecord,
} from "./dedupe-trained-properties.ts";

export interface SourceEntry {
  id: string;
  name: string;
  url: string;
  licence: string;
  use: string;
  attribution_required?: boolean;
}

export interface GoldenRow {
  id: string;
  task: string;
  source: string;
  licence: string;
  split?: string;
  synthetic?: boolean;
  provenance?: string;
  note?: string;
  checks?: string[];
  input?: {
    url?: string;
    domainHash?: string;
    text?: string;
    pageType?: string;
    measured?: Record<string, unknown>;
    [key: string]: unknown;
  };
  output?: Record<string, unknown>;
  [key: string]: unknown;
}

export type BucketName = "cases.own.jsonl" | "cases.cc-by-4.jsonl" | "cases.cc-by-sa-3.jsonl";

export interface ExcludedCase {
  caseId: string;
  source: string;
  reason: "commoncrawl_excluded" | "client_match" | "licence_excluded";
  matchedField: string;
}

export interface BenchmarkManifestCase {
  id: string;
  task: string;
  source: string;
  licence: string;
  attribution: string;
  bucket: BucketName;
  sha256: string;
  humanReviewed: false;
  reviewStatus: "pending_operator_signoff";
  reviewedBy: null;
  note: string;
}

export interface ClientMatcher {
  hosts: Set<string>;
  domainHashes: Set<string>;
  names: Set<string>;
}

const DEFAULT_ROOT = process.cwd();

export function extractHost(urlOrDomain: string | null | undefined): string {
  const normalized = normalizePropertyUrl(urlOrDomain);
  return normalized.split("/")[0]?.split(":")[0] ?? "";
}

export function hashDomain(host: string): string {
  return crypto.createHash("sha256").update(host.toLowerCase()).digest("hex").slice(0, 16);
}

/**
 * Build deterministic client-match lookup tables from `trained-properties.json`.
 * Includes full normalized name and pre-comma / pre-paren stem (when >= 2 words)
 * so records like `"The Nines Portland (Sage)"` match `"The Nines"`.
 */
export function buildClientMatcher(properties: ReadonlyArray<TrainedPropertyRecord>): ClientMatcher {
  const hosts = new Set<string>();
  const domainHashes = new Set<string>();
  const names = new Set<string>();

  for (const prop of properties) {
    const host = extractHost(prop.url);
    if (host) {
      hosts.add(host);
      domainHashes.add(hashDomain(host));
      // Mirror domain hashes computed against apex without subdomain if applicable.
      const labels = host.split(".");
      if (labels.length >= 2) {
        const apex = labels.slice(-2).join(".");
        hosts.add(apex);
        domainHashes.add(hashDomain(apex));
      }
    }

    const fullName = normalizePropertyName(prop.name);
    if (fullName && fullName !== "template") {
      names.add(fullName);
      const beforeParen = normalizePropertyName(fullName.split("(")[0]);
      if (beforeParen.split(" ").length >= 2) names.add(beforeParen);
      const beforeComma = normalizePropertyName(fullName.split(",")[0]);
      if (beforeComma.split(" ").length >= 2) names.add(beforeComma);
    }
  }

  return { hosts, domainHashes, names };
}

export function detectClientMatch(row: GoldenRow, matcher: ClientMatcher): string | null {
  const host = extractHost(row.input?.url);
  if (host && matcher.hosts.has(host)) {
    return `input.url host=${host}`;
  }
  const dHash = (row.input?.domainHash ?? "").trim().toLowerCase();
  if (dHash && matcher.domainHashes.has(dHash)) {
    return `input.domainHash=${dHash}`;
  }
  const outputName =
    typeof row.output?.name === "string" ? normalizePropertyName(row.output.name) : "";
  if (outputName && matcher.names.has(outputName)) {
    return `output.name=${outputName}`;
  }
  const textNorm = typeof row.input?.text === "string" ? normalizePropertyName(row.input.text) : "";
  if (textNorm) {
    for (const clientName of matcher.names) {
      if (clientName.length >= 6 && textNorm.includes(clientName)) {
        return `input.text matched client name "${clientName}"`;
      }
    }
  }
  return null;
}

export function bucketForLicence(licence: string): BucketName | null {
  const norm = licence.trim().toLowerCase();
  if (norm === "own" || norm === "cc0" || norm === "cc0 1.0") {
    return "cases.own.jsonl";
  }
  if (norm.startsWith("cc by 4.0")) {
    return "cases.cc-by-4.jsonl";
  }
  if (norm.startsWith("cc by-sa 3.0")) {
    return "cases.cc-by-sa-3.jsonl";
  }
  return null;
}

export function sha256Hex(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export async function computeBenchmarkPartition(rootDir = DEFAULT_ROOT) {
  const goldenRaw = await fs.readFile(path.join(rootDir, "ml/eval/golden/cases.jsonl"), "utf8");
  const sourcesRaw = await fs.readFile(path.join(rootDir, "ml/sources.yaml"), "utf8");
  const propsRaw = await fs.readFile(path.join(rootDir, "src/data/trained-properties.json"), "utf8");

  const goldenRows = goldenRaw
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l) as GoldenRow);
  const sourcesDoc = yaml.load(sourcesRaw) as { sources?: SourceEntry[] };
  const sourceById = new Map((sourcesDoc.sources ?? []).map((s) => [s.id, s] as const));
  const properties = JSON.parse(propsRaw) as TrainedPropertyRecord[];
  const matcher = buildClientMatcher(properties);

  const buckets: Record<BucketName, GoldenRow[]> = {
    "cases.own.jsonl": [],
    "cases.cc-by-4.jsonl": [],
    "cases.cc-by-sa-3.jsonl": [],
  };
  const excluded: ExcludedCase[] = [];
  const manifestCases: BenchmarkManifestCase[] = [];

  for (const row of goldenRows) {
    if (row.source === "commoncrawl") {
      excluded.push({
        caseId: row.id,
        source: row.source,
        reason: "commoncrawl_excluded",
        matchedField: "source=commoncrawl",
      });
      continue;
    }

    const clientField = detectClientMatch(row, matcher);
    if (clientField) {
      excluded.push({
        caseId: row.id,
        source: row.source,
        reason: "client_match",
        matchedField: clientField,
      });
      continue;
    }

    const sourceEntry = sourceById.get(row.source);
    const bucket = bucketForLicence(row.licence);
    if (!sourceEntry || !bucket || sourceEntry.use === "avoid" || sourceEntry.use === "eval_only") {
      excluded.push({
        caseId: row.id,
        source: row.source,
        reason: "licence_excluded",
        matchedField: `licence=${row.licence}`,
      });
      continue;
    }

    const benchmarkRow: GoldenRow = {
      ...row,
      humanReviewed: false,
      reviewStatus: "pending_operator_signoff",
      reviewedBy: null,
    };
    const serialized = JSON.stringify(benchmarkRow);
    buckets[bucket].push(benchmarkRow);
    manifestCases.push({
      id: row.id,
      task: row.task,
      source: row.source,
      licence: row.licence,
      attribution: sourceEntry.attribution_required ? `${sourceEntry.name} (${sourceEntry.url})` : "None required",
      bucket,
      sha256: sha256Hex(serialized),
      humanReviewed: false,
      reviewStatus: "pending_operator_signoff",
      reviewedBy: null,
      note: row.note ?? "",
    });
  }

  return { buckets, excluded, manifestCases, matcher, goldenCount: goldenRows.length };
}

function renderResultsSchema(): string {
  return (
    JSON.stringify(
      {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        title: "SEO Benchmark Run Result",
        type: "object",
        required: ["runId", "provider", "createdAt", "casesTotal", "casesPassed", "checks", "results"],
        additionalProperties: false,
        properties: {
          runId: { type: "string", minLength: 1 },
          provider: { type: "string", minLength: 1 },
          createdAt: { type: "string", format: "date-time" },
          casesTotal: { type: "integer", minimum: 0 },
          casesPassed: { type: "integer", minimum: 0 },
          checks: {
            type: "object",
            required: ["jsonld_valid", "grounding", "pixel_budget", "schema_required_fields"],
            additionalProperties: false,
            properties: {
              jsonld_valid: { type: "number", minimum: 0, maximum: 1 },
              grounding: { type: "number", minimum: 0, maximum: 1 },
              pixel_budget: { type: "number", minimum: 0, maximum: 1 },
              schema_required_fields: { type: "number", minimum: 0, maximum: 1 },
            },
          },
          results: {
            type: "array",
            items: {
              type: "object",
              required: ["caseId", "task", "passed", "checks"],
              properties: {
                caseId: { type: "string" },
                task: { type: "string" },
                passed: { type: "boolean" },
                checks: { type: "object", additionalProperties: { type: "boolean" } },
              },
            },
          },
        },
      },
      null,
      2,
    ) + "\n"
  );
}

function renderReadme(counts: {
  total: number;
  own: number;
  ccBy4: number;
  ccBySa3: number;
  excluded: number;
}): string {
  return `# SEO Studio Public Benchmark Candidate Staging (WS4 — Unpublished)

> **Status: \`unpublished\`** — Built from licence-clean subsets of \`ml/eval/golden/cases.jsonl\` with **0 \`commoncrawl\` rows** and **0 client matches** from \`src/data/trained-properties.json\`. Awaiting explicit operator \`humanReviewed\` sign-off and repository-split publish decision per \`docs/adr/ADR-v4-00-roadmap.md\` §6. No publish action exists here.

## Files & Strict Licence Isolation

| File | Licence | Cases |
|---|---|---:|
| \`cases.own.jsonl\` | Own / CC0 (\`repo-synthetic\`, \`wikidata\`) | ${counts.own} |
| \`cases.cc-by-4.jsonl\` | CC BY 4.0 (\`google-search-central\`, attribution required) | ${counts.ccBy4} |
| \`cases.cc-by-sa-3.jsonl\` | CC BY-SA 3.0 (\`schemaorg\`, kept isolated in its own file) | ${counts.ccBySa3} |
| \`excluded.jsonl\` | Audit log (\`commoncrawl\` + \`trained-properties.json\` matches) | ${counts.excluded} |

## Verification Gate

\`\`\`bash
npx tsx scripts/build-benchmark.ts --check
\`\`\`

Fails CI immediately if any \`commoncrawl\` row, client property match, mixed licence bucket, hash mismatch, or unapproved publish flag appears.
`;
}

function renderDatasetCard(counts: {
  goldenCount: number;
  own: number;
  ccBy4: number;
  ccBySa3: number;
  excludedCommonCrawl: number;
  excludedClient: number;
}): string {
  return `# Dataset Card — SEO Studio WS4 Public Benchmark Staging

- **Status:** \`unpublished\` (staged for review; not distributed)
- **Source input:** Read-only read of \`ml/eval/golden/cases.jsonl\` (${counts.goldenCount} frozen cases — unchanged)
- **Kept cases:** ${counts.own + counts.ccBy4 + counts.ccBySa3} (${counts.own} Own/CC0, ${counts.ccBy4} CC BY 4.0, ${counts.ccBySa3} CC BY-SA 3.0)
- **Excluded cases:** ${counts.excludedCommonCrawl + counts.excludedClient} (${counts.excludedCommonCrawl} \`commoncrawl\` copyright exclusion; ${counts.excludedClient} \`trained-properties.json\` client privacy scrub)
- **Review status:** \`pending_operator_signoff\` (\`humanReviewed: false\` preserved honestly until operator review)
`;
}

export async function writeBenchmark(rootDir = DEFAULT_ROOT): Promise<void> {
  const { buckets, excluded, manifestCases, goldenCount } = await computeBenchmarkPartition(rootDir);
  const benchDir = path.join(rootDir, "benchmark");
  await fs.mkdir(benchDir, { recursive: true });

  for (const [fileName, rows] of Object.entries(buckets) as Array<[BucketName, GoldenRow[]]>) {
    const content = rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "");
    await fs.writeFile(path.join(benchDir, fileName), content, "utf8");
  }

  const excludedContent =
    excluded.map((e) => JSON.stringify(e)).join("\n") + (excluded.length ? "\n" : "");
  await fs.writeFile(path.join(benchDir, "excluded.jsonl"), excludedContent, "utf8");

  const manifest = {
    version: 1,
    status: "unpublished",
    frozenInputCases: goldenCount,
    keptCases: manifestCases.length,
    excludedCases: excluded.length,
    commoncrawlCount: 0,
    clientMatchCount: 0,
    countsByBucket: {
      "cases.own.jsonl": buckets["cases.own.jsonl"].length,
      "cases.cc-by-4.jsonl": buckets["cases.cc-by-4.jsonl"].length,
      "cases.cc-by-sa-3.jsonl": buckets["cases.cc-by-sa-3.jsonl"].length,
    },
    cases: manifestCases,
  };
  await fs.writeFile(path.join(benchDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  await fs.writeFile(path.join(benchDir, "results.schema.json"), renderResultsSchema(), "utf8");

  const excludedCommonCrawl = excluded.filter((e) => e.reason === "commoncrawl_excluded").length;
  const excludedClient = excluded.filter((e) => e.reason === "client_match").length;
  await fs.writeFile(
    path.join(benchDir, "README.md"),
    renderReadme({
      total: manifestCases.length,
      own: buckets["cases.own.jsonl"].length,
      ccBy4: buckets["cases.cc-by-4.jsonl"].length,
      ccBySa3: buckets["cases.cc-by-sa-3.jsonl"].length,
      excluded: excluded.length,
    }),
    "utf8",
  );
  await fs.writeFile(
    path.join(benchDir, "DATASET_CARD.md"),
    renderDatasetCard({
      goldenCount,
      own: buckets["cases.own.jsonl"].length,
      ccBy4: buckets["cases.cc-by-4.jsonl"].length,
      ccBySa3: buckets["cases.cc-by-sa-3.jsonl"].length,
      excludedCommonCrawl,
      excludedClient,
    }),
    "utf8",
  );
}

export async function checkBenchmark(
  rootDir = DEFAULT_ROOT,
  options: { strictReviewed?: boolean } = {},
): Promise<{ errors: string[]; summary: { kept: number; excluded: number } }> {
  const errors: string[] = [];
  const benchDir = path.join(rootDir, "benchmark");
  const expected = await computeBenchmarkPartition(rootDir);

  let manifestRaw: string;
  try {
    manifestRaw = await fs.readFile(path.join(benchDir, "manifest.json"), "utf8");
  } catch {
    return {
      errors: ["benchmark/manifest.json missing — run `npm run benchmark:build`"],
      summary: { kept: 0, excluded: 0 },
    };
  }
  const manifest = JSON.parse(manifestRaw) as {
    status?: string;
    keptCases?: number;
    excludedCases?: number;
    cases?: Array<Record<string, unknown>>;
  };

  if (manifest.status !== "unpublished") {
    errors.push(`benchmark/manifest.json status must remain "unpublished" until operator sign-off (got ${String(manifest.status)})`);
  }

  let totalKept = 0;
  const manifestHashes = new Map(
    (manifest.cases ?? []).map((entry) => [String(entry.id ?? ""), String(entry.sha256 ?? "")] as const),
  );

  for (const bucketName of ["cases.own.jsonl", "cases.cc-by-4.jsonl", "cases.cc-by-sa-3.jsonl"] as const) {
    let raw: string;
    try {
      raw = await fs.readFile(path.join(benchDir, bucketName), "utf8");
    } catch {
      errors.push(`missing benchmark/${bucketName}`);
      continue;
    }
    const rows = raw
      .split("\n")
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l) as GoldenRow);
    totalKept += rows.length;

    if (rows.length !== expected.buckets[bucketName].length) {
      errors.push(
        `benchmark/${bucketName} row count ${rows.length} does not match expected ${expected.buckets[bucketName].length}`,
      );
    }

    for (const row of rows) {
      if (row.source === "commoncrawl") {
        errors.push(`benchmark/${bucketName} contains forbidden commoncrawl row ${row.id}`);
      }
      const clientMatch = detectClientMatch(row, expected.matcher);
      if (clientMatch) {
        errors.push(`benchmark/${bucketName} contains client match ${row.id} (${clientMatch})`);
      }
      if (bucketForLicence(row.licence) !== bucketName) {
        errors.push(`benchmark/${bucketName} has wrong-licence row ${row.id} (${row.licence})`);
      }
      const expectedSha = manifestHashes.get(row.id);
      if (!expectedSha || expectedSha !== sha256Hex(JSON.stringify(row))) {
        errors.push(`benchmark/${bucketName} row ${row.id} hash mismatch with manifest.json`);
      }
      if (options.strictReviewed && row.humanReviewed !== true) {
        errors.push(`benchmark/${bucketName} row ${row.id} missing humanReviewed: true (--strict-reviewed)`);
      }
    }
  }

  const requiredFiles = ["excluded.jsonl", "results.schema.json", "README.md", "DATASET_CARD.md"];
  for (const reqFile of requiredFiles) {
    try {
      await fs.access(path.join(benchDir, reqFile));
    } catch {
      errors.push(`missing benchmark/${reqFile}`);
    }
  }

  return {
    errors,
    summary: { kept: totalKept, excluded: expected.excluded.length },
  };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const isCheck = args.has("--check");
  const strictReviewed = args.has("--strict-reviewed");

  if (!isCheck) {
    await writeBenchmark(DEFAULT_ROOT);
    const { summary, errors } = await checkBenchmark(DEFAULT_ROOT, { strictReviewed });
    if (errors.length) {
      console.error("❌ benchmark build validation failed:", errors);
      process.exit(1);
    }
    console.log(
      `✅ built benchmark/: ${summary.kept} licence-clean cases (0 commoncrawl, 0 client matches), ${summary.excluded} excluded.`,
    );
    return;
  }

  const { errors, summary } = await checkBenchmark(DEFAULT_ROOT, { strictReviewed });
  if (errors.length) {
    console.error(`❌ benchmark check FAILED (${errors.length} issue(s)):`);
    for (const err of errors) console.error(`   - ${err}`);
    process.exit(1);
  }
  console.log(
    `✅ benchmark check passed: ${summary.kept} cases, 0 commoncrawl rows, 0 client matches (${summary.excluded} excluded, status=unpublished).`,
  );
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
