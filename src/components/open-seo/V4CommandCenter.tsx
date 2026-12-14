"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  normalizeBanglishToBengali,
  detectCrossScriptCannibalization,
} from "../../../shared/banglish-normalizer";

interface CrawlResult {
  runId: string;
  domain: string;
  pagesCrawled: number;
  healthScore: number;
  graph: {
    orphanPages: string[];
    canonicalIssues: Array<{ url: string; canonicalUrl: string; type: string }>;
    hreflangErrors: Array<{ url: string; lang: string; targetUrl: string; reason: string }>;
  };
  diff: {
    scoreDelta: number;
    newIssuesCount: number;
    resolvedIssuesCount: number;
  } | null;
}

interface GeoResult {
  origin: string;
  llmsTxtPresent: boolean;
  llmsFullTxtPresent: boolean;
  aiCrawlers: Array<{ agent: string; status: string; provenance: string }>;
  provenance: string;
}

export function V4CommandCenter() {
  const [targetUrl, setTargetUrl] = useState("https://example.com");
  const [crawling, setCrawling] = useState(false);
  const [crawlError, setCrawlError] = useState<string | null>(null);
  const [crawlResult, setCrawlResult] = useState<CrawlResult | null>(null);
  const [geoResult, setGeoResult] = useState<GeoResult | null>(null);

  const [banglishInput, setBanglishInput] = useState("dhaka hotel");
  const [bengaliKeywords, setBengaliKeywords] = useState("ঢাকা হোটেল, কক্সবাজার রিসোর্ট");

  const normalizedBn = normalizeBanglishToBengali(banglishInput);
  const collisions = detectCrossScriptCannibalization(
    bengaliKeywords.split(",").map((s) => s.trim()).filter(Boolean),
    [banglishInput]
  );

  async function handleQuickAudit(e: React.FormEvent) {
    e.preventDefault();
    setCrawling(true);
    setCrawlError(null);
    try {
      const [crawlRes, geoRes] = await Promise.all([
        fetch("/api/crawl", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: targetUrl, maxUrls: 25 }),
        }),
        fetch(`/api/geo/llms-txt?url=${encodeURIComponent(targetUrl)}`),
      ]);

      const crawlJson = await crawlRes.json();
      if (!crawlRes.ok) {
        throw new Error(crawlJson.error || "Crawl failed");
      }
      setCrawlResult(crawlJson);

      if (geoRes.ok) {
        setGeoResult(await geoRes.json());
      }
    } catch (err) {
      setCrawlError(err instanceof Error ? err.message : "Failed to run v4.0 audit");
    } finally {
      setCrawling(false);
    }
  }

  return (
    <section className="mt-6 space-y-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            SEO-Studio v4.0 Command Center
          </span>
          <h2 className="text-lg font-semibold text-white">
            Site Crawl, GEO Readiness &amp; Bangla Intelligence
          </h2>
        </div>
        <Link
          href="/crawl"
          className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
        >
          Open Full Crawl Graph →
        </Link>
      </div>

      <form onSubmit={handleQuickAudit} className="flex flex-wrap gap-2">
        <input
          type="url"
          required
          value={targetUrl}
          onChange={(e) => setTargetUrl(e.target.value)}
          placeholder="https://yoursite.com"
          className="flex-1 min-w-[240px] rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={crawling}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {crawling ? "Crawling & Auditing..." : "Run v4.0 Site & GEO Audit"}
        </button>
      </form>

      {crawlError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {crawlError}
        </div>
      )}

      {(crawlResult || geoResult) && (
        <div className="grid gap-3 md:grid-cols-3">
          {crawlResult && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-1">
              <div className="text-xs text-zinc-400">Site Crawl ({crawlResult.pagesCrawled} pages)</div>
              <div className="text-xl font-bold text-emerald-400">
                {crawlResult.healthScore}/100
                {crawlResult.diff && (
                  <span className="ml-2 text-xs font-normal text-zinc-300">
                    ({crawlResult.diff.scoreDelta >= 0 ? "+" : ""}
                    {crawlResult.diff.scoreDelta})
                  </span>
                )}
              </div>
              <div className="text-[11px] text-zinc-400">
                Orphans: {crawlResult.graph.orphanPages.length} · Canonicals:{" "}
                {crawlResult.graph.canonicalIssues.length} · Hreflang:{" "}
                {crawlResult.graph.hreflangErrors.length}
              </div>
            </div>
          )}

          {geoResult && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-1">
              <div className="text-xs text-zinc-400">GEO &amp; llms.txt ({geoResult.provenance})</div>
              <div className="text-sm font-semibold text-white">
                /llms.txt: {geoResult.llmsTxtPresent ? "Present" : "Missing"} · /llms-full.txt:{" "}
                {geoResult.llmsFullTxtPresent ? "Present" : "Missing"}
              </div>
              <div className="text-[11px] text-zinc-400">
                AI Bots:{" "}
                {geoResult.aiCrawlers
                  .slice(0, 3)
                  .map((c) => `${c.agent}:${c.status}`)
                  .join(", ")}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3.5 space-y-2">
        <div className="text-xs font-semibold text-zinc-200">
          South Asian Banglish (bn-Latn) ↔ Bengali (bn) Cannibalization Check
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <input
            type="text"
            value={banglishInput}
            onChange={(e) => setBanglishInput(e.target.value)}
            placeholder="Banglish query (e.g. dhaka hotel)"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="text"
            value={bengaliKeywords}
            onChange={(e) => setBengaliKeywords(e.target.value)}
            placeholder="Bengali keywords (comma-separated)"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span>
            Normalized Bengali: <strong className="text-emerald-300">{normalizedBn}</strong>
          </span>
          <span>
            Cannibalization:{" "}
            <strong className={collisions.length > 0 ? "text-amber-300" : "text-zinc-300"}>
              {collisions.length > 0 ? `${collisions.length} collision(s) detected` : "None"}
            </strong>
          </span>
        </div>
      </div>
    </section>
  );
}
