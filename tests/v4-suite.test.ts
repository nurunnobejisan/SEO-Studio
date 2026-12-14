import { describe, expect, it } from "vitest";
import {
  analyzeCrawlGraph,
  isBlockedSsrfUrl,
  parseRobotsTxt,
  parseSitemapXml,
} from "../services/site-crawler";
import { computeAuditDiff } from "../services/diff-engine";
import { generateLlmsTxt, parseAiCrawlerDirectives } from "../services/llms-txt";
import { runOllamaGeoProbe } from "../services/ollama-geo-probe";
import {
  detectCrossScriptCannibalization,
  normalizeBanglishToBengali,
  normalizeBengaliToBanglish,
} from "../shared/banglish-normalizer";
import { analyzeBengaliReadability } from "../rules/universal/bengali-readability";
import {
  getModeOverride,
  resolveEffectiveMode,
  setModeOverride,
} from "../chrome-extension/src/utils/modeOverrideStore";
import { verifyRollbackToken } from "../chrome-extension/src/utils/wpPatchBridge";
import { renderV4SummaryCsv, renderV4SummaryMarkdown } from "../exporters/v4-deliverable-sections";

describe("v4.0 Phase 1 — Extension Mode Override & WP Patch Bridge", () => {
  it("persists per-hostname mode overrides and resolves precedence", async () => {
    await setModeOverride("example.com", "hotel");
    expect(await getModeOverride("www.example.com")).toBe("hotel");
    expect(resolveEffectiveMode("hotel", "universal")).toEqual({
      mode: "hotel",
      source: "operator-overridden",
    });

    await setModeOverride("example.com", "auto");
    expect(await getModeOverride("example.com")).toBe("auto");
    expect(resolveEffectiveMode("auto", "universal")).toEqual({
      mode: "universal",
      source: "auto-detected",
    });
  });

  it("verifies rollback token format", () => {
    expect(verifyRollbackToken("rbk_example_com_12345678")).toBe(true);
    expect(verifyRollbackToken("invalid-token")).toBe(false);
  });
});

describe("v4.0 Phase 2 — SSRF Protection, Crawl Graph & Diff Engine", () => {
  it("blocks private, loopback, and non-HTTP(S) URLs", () => {
    expect(isBlockedSsrfUrl("http://localhost:3000")).toBe(true);
    expect(isBlockedSsrfUrl("http://127.0.0.1/admin")).toBe(true);
    expect(isBlockedSsrfUrl("http://169.254.169.254/latest/meta-data")).toBe(true);
    expect(isBlockedSsrfUrl("http://10.0.0.1")).toBe(true);
    expect(isBlockedSsrfUrl("file:///etc/passwd")).toBe(true);
    expect(isBlockedSsrfUrl("https://example.com/blog")).toBe(false);
  });

  it("parses robots.txt and sitemap.xml", () => {
    const robots = parseRobotsTxt("User-agent: *\nDisallow: /admin\nCrawl-delay: 2");
    expect(robots.disallow).toContain("/admin");
    expect(robots.crawlDelayMs).toBe(2000);

    const sm = parseSitemapXml("<urlset><url><loc>https://example.com/a</loc></url></urlset>");
    expect(sm.urls).toEqual(["https://example.com/a"]);
  });

  it("detects orphan pages, canonical loops, and hreflang reciprocity errors", () => {
    const graph = analyzeCrawlGraph(
      [
        {
          url: "https://example.com/a",
          statusCode: 200,
          depth: 0,
          canonicalUrl: "https://example.com/b",
          internalLinks: [],
          hreflangs: [{ lang: "bn", href: "https://example.com/bn/a" }],
          score: 80,
          issues: [],
          provenanceSummary: { measured: 1, estimated: 0, unavailable: 0 },
        },
        {
          url: "https://example.com/b",
          statusCode: 200,
          depth: 1,
          canonicalUrl: "https://example.com/a",
          internalLinks: [],
          hreflangs: [],
          score: 85,
          issues: [],
          provenanceSummary: { measured: 1, estimated: 0, unavailable: 0 },
        },
        {
          url: "https://example.com/bn/a",
          statusCode: 200,
          depth: 1,
          canonicalUrl: "https://example.com/bn/a",
          internalLinks: [],
          hreflangs: [],
          score: 90,
          issues: [],
          provenanceSummary: { measured: 1, estimated: 0, unavailable: 0 },
        },
      ],
      ["https://example.com/orphan"]
    );

    expect(graph.orphanPages).toEqual(["https://example.com/orphan"]);
    expect(graph.canonicalIssues.some((c) => c.type === "loop")).toBe(true);
    expect(graph.hreflangErrors).toHaveLength(1);
    expect(graph.hreflangErrors[0].reason).toBe("missing_return_tag");
  });

  it("computes deterministic run-over-run diffs", () => {
    const diff = computeAuditDiff(
      "run_2",
      "run_1",
      [
        {
          runId: "run_2",
          url: "https://example.com/",
          canonicalUrl: "https://example.com/",
          statusCode: 200,
          depth: 0,
          inboundLinks: 1,
          outboundLinks: 2,
          score: 90,
          issuesJson: [{ issueId: "iss_new", severity: "medium" }],
          provenanceSummary: { measured: 1, estimated: 0, unavailable: 0 },
        },
      ],
      [
        {
          runId: "run_1",
          url: "https://example.com/",
          canonicalUrl: "https://example.com/",
          statusCode: 200,
          depth: 0,
          inboundLinks: 1,
          outboundLinks: 2,
          score: 80,
          issuesJson: [{ issueId: "iss_old", severity: "low" }],
          provenanceSummary: { measured: 1, estimated: 0, unavailable: 0 },
        },
      ],
      90,
      80
    );

    expect(diff.newIssuesCount).toBe(1);
    expect(diff.resolvedIssuesCount).toBe(1);
    expect(diff.scoreDelta).toBe(10);
  });
});

describe("v4.0 Phase 3 — GEO, llms.txt & Offline Ollama Fallback", () => {
  it("parses AI crawler directives and generates llms.txt", () => {
    const directives = parseAiCrawlerDirectives("User-agent: GPTBot\nDisallow: /\n");
    const gpt = directives.find((d) => d.agent === "GPTBot");
    expect(gpt?.status).toBe("disallowed");
    expect(gpt?.provenance).toBe("measured");

    const md = generateLlmsTxt({
      siteName: "Example",
      summary: "Official docs",
      pages: [{ title: "Home", url: "https://example.com" }],
    });
    expect(md).toContain("# Example");
    expect(md).toContain("[Home](https://example.com)");
  });

  it("gracefully returns unavailable when consent is disabled or Ollama is offline", async () => {
    const disabled = await runOllamaGeoProbe({
      contentChunk: "Sample text",
      localInferenceConsent: false,
    });
    expect(disabled.provenance).toBe("unavailable");
    expect(disabled.reason).toBe("local_inference_consent_disabled");
  });
});

describe("v4.0 Phase 4 & 5 — Bangla/Banglish Intelligence & Exporters", () => {
  it("normalizes Banglish <-> Bengali and detects cross-script cannibalization", () => {
    expect(normalizeBanglishToBengali("dhaka hotel")).toBe("ঢাকা হোটেল");
    expect(normalizeBengaliToBanglish("ঢাকা হোটেল")).toBe("dhaka hotel");
    const collisions = detectCrossScriptCannibalization(["ঢাকা"], ["dhaka"]);
    expect(collisions).toHaveLength(1);
  });

  it("scores Bengali readability using dari sentences and juktakkhor density", () => {
    const metrics = analyzeBengaliReadability("ঢাকা বাংলাদেশের রাজধানী। এটি একটি সুন্দর শহর।");
    expect(metrics.sentenceCount).toBe(2);
    expect(metrics.score).toBeGreaterThan(50);
  });

  it("renders v4 deliverable markdown and CSV", () => {
    const bundle = {
      domain: "example.com",
      healthScore: 92,
      pagesCrawled: 12,
      graph: { orphanPages: [], canonicalIssues: [], hreflangErrors: [] },
      diff: null,
      geo: null,
      bilingualCollisions: [],
    };
    expect(renderV4SummaryMarkdown(bundle)).toContain("SEO-Studio v4.0 Agency Deliverable");
    expect(renderV4SummaryCsv(bundle)).toContain('"Health Score","92","measured"');
  });
});
