/** WS4 PR 4a — Public benchmark exclusion & licence isolation gate tests. */

import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkBenchmark, writeBenchmark } from "../scripts/build-benchmark.ts";

describe("WS4 — build-benchmark safety gates", () => {
  it("excludes all commoncrawl rows and all trained-properties client matches in benchmark/", async () => {
    const result = await checkBenchmark(process.cwd());
    expect(result.errors).toEqual([]);
    expect(result.summary.kept).toBe(33);
    expect(result.summary.excluded).toBe(19);

    const own = readFileSync("benchmark/cases.own.jsonl", "utf8");
    const ccBy4 = readFileSync("benchmark/cases.cc-by-4.jsonl", "utf8");
    const ccBySa3 = readFileSync("benchmark/cases.cc-by-sa-3.jsonl", "utf8");
    const excluded = readFileSync("benchmark/excluded.jsonl", "utf8");

    expect(own + ccBy4 + ccBySa3).not.toContain("commoncrawl");
    expect(own + ccBy4 + ccBySa3).not.toContain("thenines.com");
    expect(excluded).toContain("commoncrawl_excluded");
    expect(excluded).toContain("client_match");

    // Licence isolation: CC BY-SA 3.0 never leaks into Own or CC BY 4.0 files.
    expect(own).not.toContain("CC BY-SA 3.0");
    expect(ccBy4).not.toContain("CC BY-SA 3.0");
    expect(ccBySa3).toContain("CC BY-SA 3.0");
  });

  it("fails closed when a commoncrawl or client row is injected into benchmark output", async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "seo-bench-test-"));
    try {
      mkdirSync(path.join(tmp, "ml/eval/golden"), { recursive: true });
      mkdirSync(path.join(tmp, "src/data"), { recursive: true });
      writeFileSync(
        path.join(tmp, "ml/eval/golden/cases.jsonl"),
        readFileSync(path.join(process.cwd(), "ml/eval/golden/cases.jsonl"), "utf8"),
      );
      writeFileSync(
        path.join(tmp, "ml/sources.yaml"),
        readFileSync(path.join(process.cwd(), "ml/sources.yaml"), "utf8"),
      );
      writeFileSync(
        path.join(tmp, "src/data/trained-properties.json"),
        readFileSync(path.join(process.cwd(), "src/data/trained-properties.json"), "utf8"),
      );

      await writeBenchmark(tmp);
      expect((await checkBenchmark(tmp)).errors).toEqual([]);

      // Strict review mode fails because no review was fabricated.
      const strict = await checkBenchmark(tmp, { strictReviewed: true });
      expect(strict.errors.some((e) => e.includes("--strict-reviewed"))).toBe(true);

      // Inject a leaked client host into cases.own.jsonl and confirm --check fails.
      const ownPath = path.join(tmp, "benchmark/cases.own.jsonl");
      const leaked = JSON.stringify({
        id: "leaked",
        task: "schema_generation",
        source: "repo-synthetic",
        licence: "Own",
        input: { url: "https://thenines.com/" },
      });
      writeFileSync(ownPath, readFileSync(ownPath, "utf8") + leaked + "\n");
      const afterLeak = await checkBenchmark(tmp);
      expect(afterLeak.errors.some((e) => e.includes("client match"))).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
