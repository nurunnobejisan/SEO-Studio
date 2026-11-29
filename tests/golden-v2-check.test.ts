import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluateGoldenV2,
  GOLDEN_BN_CANDIDATE_TARGET,
} from "../scripts/check-golden-v2";
import { bnCandidateRows } from "../scripts/generate-bn-golden";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function sha256(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function makeCase(i: number, task: "schema_generation" | "metadata_generation", overrides: Record<string, unknown> = {}) {
  const url = `https://heldout-hotel-${i}.example/`;
  const domainHash = sha256(`heldout-hotel-${i}.example`).slice(0, 16);
  const output =
    task === "schema_generation"
      ? { "@context": "https://schema.org", "@type": "Hotel", name: `Hotel ${i}` }
      : {
          title: `Hotel ${i} — Official Site`,
          metaDescription: `Book direct at Hotel ${i} for downtown rooms.`,
        };
  return {
    id: sha256(`${task}:${i}:${url}`),
    task,
    input: { url, domainHash, measured: {}, text: `Hotel ${i}` },
    output,
    provenance: "measured",
    source: "wdc-2024",
    licence: "Common Crawl Terms of Use",
    synthetic: false,
    split: "eval",
    createdAt: "2026-11-28T00:00:00.000Z",
    checks: task === "schema_generation" ? ["jsonld_valid"] : ["title_budget"],
    note: `Human reviewed case ${i}`,
    humanReviewed: true,
    reviewedBy: "operator-1",
    reviewedAt: "2026-11-29T00:00:00Z",
    reviewStatus: "approved",
    ...overrides,
  };
}

describe("WP9 — golden v2 validator and leakage checks", () => {
  it("allows empty scaffolding with --allow-partial and fails strict 75/75 coverage", async () => {
    const partial = await evaluateGoldenV2({ allowPartial: true });
    expect(partial.ok).toBe(true);
    expect(partial.errors).toEqual([]);

    const strict = await evaluateGoldenV2({ allowPartial: false });
    expect(strict.ok).toBe(false);
    expect(strict.errors.some((e) => e.includes("0/75"))).toBe(true);
  });

  it("rejects unreviewed candidates and training host overlap", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-v2-"));
    tempDirs.push(dir);

    const trainFile = path.join(dir, "sft-v2.jsonl");
    writeFileSync(
      trainFile,
      JSON.stringify({
        messages: [
          { role: "system", content: "s" },
          { role: "user", content: "u" },
          { role: "assistant", content: "a" },
        ],
        meta: {
          split: "train",
          hostHash: sha256("heldout-hotel-1.example").slice(0, 16),
          domainHash: sha256("heldout-hotel-1.example").slice(0, 16),
        },
        input: { url: "https://heldout-hotel-1.example/rooms" },
      }) + "\n",
      "utf8",
    );

    const casesPath = path.join(dir, "cases.jsonl");
    writeFileSync(
      casesPath,
      [
        JSON.stringify(makeCase(1, "schema_generation", { humanReviewed: true })),
        JSON.stringify(makeCase(2, "metadata_generation", { humanReviewed: false })),
      ].join("\n") + "\n",
      "utf8",
    );

    const res = await evaluateGoldenV2({ casesPath, trainFilePath: trainFile, allowPartial: true });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes("overlaps with training split"))).toBe(true);
    expect(res.errors.some((e) => e.includes("humanReviewed: true"))).toBe(true);
  });

  it("rejects host and domainHash overlap with the frozen golden v1 eval set", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-v2-v1-overlap-"));
    tempDirs.push(dir);

    const host = "v1-golden-hotel.example";
    const domainHash = sha256(host).slice(0, 16);
    const v1Path = path.join(dir, "golden-v1.jsonl");
    writeFileSync(
      v1Path,
      JSON.stringify({ input: { url: `https://${host}/`, domainHash } }) + "\n",
      "utf8",
    );

    const casesPath = path.join(dir, "cases.jsonl");
    writeFileSync(
      casesPath,
      JSON.stringify(
        makeCase(3, "schema_generation", {
          input: { url: `https://${host}/rooms`, domainHash, measured: {}, text: "Hotel 3" },
        }),
      ) + "\n",
      "utf8",
    );

    const res = await evaluateGoldenV2({ casesPath, goldenV1Path: v1Path, allowPartial: true });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes("host") && e.includes("golden v1"))).toBe(true);
    expect(res.errors.some((e) => e.includes("domainHash") && e.includes("golden v1"))).toBe(true);
  });

  it("passes strict gate when >= 75 schema and >= 75 metadata reviewed non-overlapping cases exist", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-v2-full-"));
    tempDirs.push(dir);

    const rows: string[] = [];
    for (let i = 0; i < 75; i += 1) {
      rows.push(JSON.stringify(makeCase(i, "schema_generation")));
      rows.push(JSON.stringify(makeCase(i + 1000, "metadata_generation")));
    }
    const casesPath = path.join(dir, "cases.jsonl");
    writeFileSync(casesPath, rows.join("\n") + "\n", "utf8");

    const res = await evaluateGoldenV2({ casesPath, allowPartial: false });
    expect(res.ok).toBe(true);
    expect(res.counts.schema_generation).toBe(75);
    expect(res.counts.metadata_generation).toBe(75);
  });

  it("fails strict promotion when the train exclusion file is missing", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-v2-strict-"));
    tempDirs.push(dir);
    const casesPath = path.join(dir, "cases.jsonl");
    writeFileSync(
      casesPath,
      [makeCase(1, "schema_generation"), makeCase(2, "metadata_generation")]
        .map((row) => JSON.stringify(row))
        .join("\n") + "\n",
      "utf8",
    );

    const res = await evaluateGoldenV2({
      casesPath,
      trainFilePath: path.join(dir, "missing-sft-v2.jsonl"),
      allowPartial: false,
      targetPerTask: 1,
      requireTrainFile: true,
    });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes("cannot read train exclusion file"))).toBe(true);
  });

  it("requires a complete operator signature before promotion", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-v2-signature-"));
    tempDirs.push(dir);
    const casesPath = path.join(dir, "cases.jsonl");
    writeFileSync(
      casesPath,
      JSON.stringify(
        makeCase(4, "schema_generation", {
          reviewedBy: undefined,
          reviewedAt: undefined,
          reviewStatus: "pending_human_review",
        }),
      ) + "\n",
      "utf8",
    );

    const res = await evaluateGoldenV2({
      casesPath,
      allowPartial: true,
      targetPerTask: 1,
    });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes("humanReviewed: true and reviewedBy"))).toBe(true);
    expect(res.errors.some((e) => e.includes("require reviewedAt"))).toBe(true);
    expect(res.errors.some((e) => e.includes("require reviewStatus=approved"))).toBe(true);
  });

  it("validates the committed BN split as unreviewed deterministic candidates", async () => {
    const rows = bnCandidateRows();
    expect(rows.length).toBeGreaterThanOrEqual(GOLDEN_BN_CANDIDATE_TARGET);
    expect(new Set(rows.map((row) => row.input.domainHash)).size).toBe(rows.length);

    const res = await evaluateGoldenV2({ mode: "bn_candidates", allowPartial: false });
    expect(res.ok).toBe(true);
    expect(res.counts.metadata_generation_bn).toBe(rows.length);
    expect(res.errors).toEqual([]);
  });

  it("keeps the operator-only BN promotion gate failing until rows are signed off", async () => {
    const unreviewed = await evaluateGoldenV2({ mode: "bn_promoted", allowPartial: true });
    expect(unreviewed.ok).toBe(false);
    expect(unreviewed.errors.some((e) => e.includes("humanReviewed: true and reviewedBy"))).toBe(true);

    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-bn-promote-"));
    tempDirs.push(dir);
    const casesPath = path.join(dir, "reviewed.jsonl");
    writeFileSync(
      casesPath,
      JSON.stringify({
        ...bnCandidateRows()[0]!,
        humanReviewed: true,
        reviewedBy: "operator-1",
        reviewedAt: "2026-11-29T00:00:00Z",
        reviewStatus: "approved",
      }) + "\n",
      "utf8",
    );
    const reviewed = await evaluateGoldenV2({
      casesPath,
      mode: "bn_promoted",
      allowPartial: true,
    });
    expect(reviewed.errors).toEqual([]);
  });

  it("refuses to promote a BN candidate and rejects tampered deterministic output", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "golden-bn-"));
    tempDirs.push(dir);
    const row = bnCandidateRows()[0]!;

    const promotedPath = path.join(dir, "promoted.jsonl");
    writeFileSync(
      promotedPath,
      JSON.stringify({ ...row, humanReviewed: true, reviewedBy: "operator" }) + "\n",
      "utf8",
    );
    const promoted = await evaluateGoldenV2({
      casesPath: promotedPath,
      mode: "bn_candidates",
      allowPartial: true,
    });
    expect(promoted.errors.some((e) => e.includes("must stay humanReviewed: false"))).toBe(true);

    const tamperedPath = path.join(dir, "tampered.jsonl");
    writeFileSync(
      tamperedPath,
      JSON.stringify({
        ...row,
        output: { title: "invented title", description: "invented description" },
      }) + "\n",
      "utf8",
    );
    const tampered = await evaluateGoldenV2({
      casesPath: tamperedPath,
      mode: "bn_candidates",
      allowPartial: true,
    });
    expect(
      tampered.errors.some((e) => e.includes("not the deterministic synthesis"))
    ).toBe(true);
  });
});
