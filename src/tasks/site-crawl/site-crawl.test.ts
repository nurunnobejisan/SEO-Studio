import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getCrawlPages, RateLimiter, type FetchPageResult } from "@/core/crawler";
import { PageSnapshotSchema } from "../../../rules/schema";
import { runSiteCrawlTask } from "@/tasks/site-crawl";

const FIXTURE_DIR = path.resolve(__dirname, "../../../tests/fixtures/crawl");
const readFixture = (name: string) => fs.readFileSync(path.join(FIXTURE_DIR, name), "utf-8");

describe("tasks/site-crawl", () => {
  it("runs chunked batches and completes a site crawl using mocked fetch", async () => {
    const pagesByUrl: Record<string, FetchPageResult> = {
      "https://hotelx.example.com/": {
        url: "https://hotelx.example.com/",
        finalUrl: "https://hotelx.example.com/",
        statusCode: 200,
        redirectChain: [],
        html: readFixture("clean.html"),
        responseTimeMs: 30,
      },
      "https://hotelx.example.com/rooms": {
        url: "https://hotelx.example.com/rooms",
        finalUrl: "https://hotelx.example.com/rooms",
        statusCode: 200,
        redirectChain: [],
        html: readFixture("missing-title.html"),
        responseTimeMs: 25,
      },
      "https://hotelx.example.com/dining": {
        url: "https://hotelx.example.com/dining",
        finalUrl: "https://hotelx.example.com/dining",
        statusCode: 200,
        redirectChain: [],
        html: readFixture("duplicate-h1.html"),
        responseTimeMs: 28,
      },
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = input.toString();
      if (u.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nAllow: /", { status: 200 });
      }
      if (u.endsWith("/sitemap.xml")) {
        return new Response("", { status: 404 });
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;

    try {
      const fastLimiter = new RateLimiter(1000);
      const mockFetchPage = async (url: string): Promise<FetchPageResult> =>
        pagesByUrl[url] ?? {
          url,
          finalUrl: url,
          statusCode: 404,
          redirectChain: [],
          html: "",
          responseTimeMs: 10,
        };

      // Batch 1: 1 page
      const step1 = await runSiteCrawlTask(
        { url: "https://hotelx.example.com/", maxPages: 10, crawlDepth: 2, batchSize: 1 },
        { rateLimiter: fastLimiter, fetchPage: mockFetchPage },
      );

      expect(step1.status).toBe("Running");
      expect(step1.output.progress.crawled).toBe(1);
      expect(step1.output.progress.discovered).toBeGreaterThanOrEqual(3);

      // Step remaining batches
      const step2 = await runSiteCrawlTask(
        { crawlRunId: step1.output.crawlRunId, batchSize: 10, runAllBatches: true },
        { rateLimiter: fastLimiter, fetchPage: mockFetchPage },
      );

      expect(step2.output.status).toBe("completed");
      expect(step2.output.progress.crawled).toBe(3);
      expect(step2.output.siteSummary.issueCounts["missing-title"]).toBe(1);
      expect(step2.output.siteSummary.issueCounts["duplicate-h1"]).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("uses the Go snapshot while preserving the existing crawl output and storage path", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200 });
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const snapshot = PageSnapshotSchema.parse(
      JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../contracts/fixtures/page-snapshot.sample.json"), "utf8")),
    );
    const fetchSnapshot = vi.fn(async () => ({
      snapshot,
      provenance: { title: "measured" as const },
    }));
    const fetchPage = vi.fn(async (url: string): Promise<FetchPageResult> => ({
      url,
      finalUrl: url,
      statusCode: 200,
      redirectChain: [],
      html: "<title>TypeScript fallback</title>",
      responseTimeMs: 1,
    }));

    try {
      const result = await runSiteCrawlTask(
        { url: "https://example.com/en/", maxPages: 1, crawlDepth: 0, batchSize: 1 },
        { rateLimiter: new RateLimiter(1000), fetchSnapshot, fetchPage },
      );
      const pages = await getCrawlPages(result.output.crawlRunId);
      expect(fetchSnapshot).toHaveBeenCalledOnce();
      expect(fetchPage).not.toHaveBeenCalled();
      expect(pages[0].title).toBe("Example Hotel | Official Website");
      expect(result.output.progress.crawled).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("falls back to the existing TypeScript fetcher when the Go URL is unset", async () => {
    const originalFetch = globalThis.fetch;
    const mockedFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200 });
      return new Response("", { status: 404 });
    });
    globalThis.fetch = mockedFetch as typeof fetch;
    const fetchPage = vi.fn(async (url: string): Promise<FetchPageResult> => ({
      url,
      finalUrl: url,
      statusCode: 200,
      redirectChain: [],
      html: "<title>TypeScript fallback</title><h1>Fallback page</h1>",
      responseTimeMs: 1,
    }));
    vi.stubEnv("CRAWLER_GO_URL", "");

    try {
      const result = await runSiteCrawlTask(
        { url: "https://hotelx.example.com/", maxPages: 1, crawlDepth: 0, batchSize: 1 },
        { rateLimiter: new RateLimiter(1000), fetchPage },
      );
      expect(fetchPage).toHaveBeenCalledOnce();
      expect(mockedFetch.mock.calls.some(([input]) => input.toString().endsWith("/crawl"))).toBe(false);
      expect(result.output.progress.crawled).toBe(1);
    } finally {
      vi.unstubAllEnvs();
      globalThis.fetch = originalFetch;
    }
  });
});
