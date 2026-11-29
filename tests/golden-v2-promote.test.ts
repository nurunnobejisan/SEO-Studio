import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { MlGoldenCaseSchema } from "../schemas/ml-example.ts";
import { buildPromotedCases, promoteGoldenV2 } from "../scripts/promote-golden-v2.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function fixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "golden-v2-promote-"));
  tempDirs.push(dir);
  const id = crypto.createHash("sha256").update("promote-test").digest("hex");
  const candidate = {
    id,
    task: "schema_generation",
    input: {
      url: "https://promote-test.example/",
      domainHash: crypto.createHash("sha256").update("promote-test.example").digest("hex").slice(0, 16),
      measured: {},
    },
    output: { "@context": "https://schema.org", "@type": "Hotel", name: "Promote Test" },
    provenance: "estimated",
    source: "repo-synthetic",
    licence: "Own",
    synthetic: true,
    split: "eval",
    createdAt: "2026-11-29T00:00:00Z",
    checks: ["jsonld_valid"],
    note: "UNREVIEWED CANDIDATE — verify before promotion.",
    humanReviewed: false,
    reviewStatus: "pending_human_review",
  };
  const candidatesPath = path.join(dir, "candidates.jsonl");
  writeFileSync(candidatesPath, `${JSON.stringify(candidate)}\n`, "utf8");
  return { dir, id, candidatesPath, candidate };
}

describe("WS3 PR 3a — operator-only golden v2 promotion", () => {
  it("adds an explicit operator signature and replaces the unreviewed note", () => {
    const { id, candidatesPath } = fixture();
    const rows = buildPromotedCases({
      candidatesPath,
      operator: "operator-1",
      approvedIds: [id],
      notes: { [id]: "Checked schema types and grounding against the held-out source." },
      reviewedAt: "2026-11-29T12:00:00Z",
      confirm: true,
    });

    expect(rows).toHaveLength(1);
    const row = JSON.parse(rows[0]!);
    expect(row.humanReviewed).toBe(true);
    expect(row.reviewedBy).toBe("operator-1");
    expect(row.reviewedAt).toBe("2026-11-29T12:00:00Z");
    expect(row.reviewStatus).toBe("approved");
    expect(row.note).toContain("Checked schema types");
    expect(MlGoldenCaseSchema.safeParse(row).success).toBe(true);
  });

  it("refuses implicit promotion and unspecified review notes", () => {
    const { id, candidatesPath } = fixture();
    const base = {
      candidatesPath,
      operator: "operator-1",
      approvedIds: [id],
      notes: { [id]: "Reviewed against the held-out source page." },
      reviewedAt: "2026-11-29T12:00:00Z",
    };

    expect(() => buildPromotedCases({ ...base, confirm: false })).toThrow(/--confirm/);
    expect(() => buildPromotedCases({ ...base, confirm: true, notes: {} })).toThrow(/review note/);
    expect(() =>
      buildPromotedCases({
        ...base,
        confirm: true,
        approvedIds: ["not-a-real-candidate-id"],
        notes: { "not-a-real-candidate-id": "Reviewed against the held-out source page." },
      }),
    ).toThrow(/not found in the candidate queue/);
  });

  it("refuses to overwrite an existing promoted set without --force", () => {
    const { id, candidatesPath, dir } = fixture();
    const outputPath = path.join(dir, "cases.jsonl");
    writeFileSync(outputPath, "existing reviewed case\n", "utf8");
    const options = {
      candidatesPath,
      outputPath,
      operator: "operator-1",
      approvedIds: [id],
      notes: { [id]: "Reviewed against the held-out source page." },
      reviewedAt: "2026-11-29T12:00:00Z",
      confirm: true,
    };

    expect(() => promoteGoldenV2(options)).toThrow(/not empty/);
    const result = promoteGoldenV2({ ...options, force: true });
    expect(result.overwrote).toBe(true);
    expect(readFileSync(outputPath, "utf8")).toContain("operator-1");
  });
});
