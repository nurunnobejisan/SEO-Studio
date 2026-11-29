import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARRIVE_SAMPLE_URL,
  SITEMAP_PROGRESS_STEPS,
  SITEMAP_TIMEOUT_MS,
} from "@/components/pages/SitemapAuditClient";

const source = readFileSync(
  resolve(__dirname, "../src/components/pages/SitemapAuditClient.tsx"),
  "utf8",
);

describe("Sitemap Audit sample flow", () => {
  it("uses a named sample constant for both the input and the audit request", () => {
    expect(ARRIVE_SAMPLE_URL).toBe("https://www.arrivehotels.com/sitemap.xml");
    expect(source).toMatch(
      /setSitemapInput\(ARRIVE_SAMPLE_URL\);\s*void runAudit\(ARRIVE_SAMPLE_URL\)/,
    );
    expect(source).not.toContain('void runAudit("https://www.arrivehotels.com/sitemap.xml")');
  });

  it("shows changing progress, a cancel action and a sub-60s timeout", () => {
    expect(SITEMAP_PROGRESS_STEPS).toEqual([
      "Fetching sitemap index…",
      "Parsing child sitemaps…",
      "Categorizing URLs…",
    ]);
    expect(SITEMAP_TIMEOUT_MS).toBe(55_000);
    expect(source).toContain("signal: controller.signal");
    expect(source).toContain("controller.abort()");
    expect(source).toContain("Sitemap audit cancelled.");
    expect(source).toContain("Sitemap audit timed out after");
    expect(source).toContain("Elapsed ${elapsedSeconds}s");
    expect(source).toMatch(/>\s*Cancel\s*</);
  });
});
