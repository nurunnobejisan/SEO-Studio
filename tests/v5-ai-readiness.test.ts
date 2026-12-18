import { describe, expect, it } from "vitest";
import { analyzeRobotsTxt, generateLlmsTxt } from "../src/core/v5/robots-llms-analyzer";

describe("v5 AI-Readiness & Robots/llms.txt Analyzer", () => {
  it("detects blocked and allowed AI crawlers accurately", () => {
    const robots = `
User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /

Sitemap: https://graaho.com/sitemap.xml
`;
    const result = analyzeRobotsTxt(robots);
    expect(result.sitemaps).toEqual(["https://graaho.com/sitemap.xml"]);
    expect(result.provenance).toBe("measured");

    const gpt = result.aiCrawlers.find((c) => c.bot === "GPTBot");
    const claude = result.aiCrawlers.find((c) => c.bot === "ClaudeBot");
    expect(gpt?.allowed).toBe(false);
    expect(claude?.allowed).toBe(true);
    expect(result.score).toBeGreaterThan(80);
  });

  it("generates valid deterministic llms.txt markdown", () => {
    const txt = generateLlmsTxt({
      siteName: "Graaho",
      domain: "https://www.graaho.com/",
      summary: "AI, Cloud, Data & Software Engineering.",
    });
    expect(txt).toContain("# Graaho");
    expect(txt).toContain("> AI, Cloud, Data & Software Engineering.");
    expect(txt).toContain("https://www.graaho.com/");
    expect(txt).toContain("https://www.graaho.com/sitemap.xml");
  });
});
