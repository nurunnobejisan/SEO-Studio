"use client";

import React, { useState } from "react";

interface CrawlSummary {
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
    prevRunId: string;
    newIssuesCount: number;
    resolvedIssuesCount: number;
    scoreDelta: number;
  } | null;
}

export default function SiteCrawlDashboardPage() {
  const [url, setUrl] = useState("https://example.com");
  const [maxUrls, setMaxUrls] = useState(50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CrawlSummary | null>(null);

  async function handleRunCrawl(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, maxUrls }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Crawl failed");
      }
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run crawl");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl p-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Site Crawl &amp; Historical Diff Engine</h1>
        <p className="text-sm text-zinc-400">
          Bounded BFS crawler with SSRF protection, orphan/canonical/hreflang graph analysis, and run-over-run regression diffs.
        </p>
      </header>

      <form onSubmit={handleRunCrawl} className="flex flex-wrap gap-3 items-end">
        <label className="flex-1 min-w-[260px] text-xs space-y-1">
          <span className="text-zinc-400">Seed URL</span>
          <input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="w-28 text-xs space-y-1">
          <span className="text-zinc-400">Max URLs</span>
          <input
            type="number"
            min={1}
            max={1000}
            value={maxUrls}
            onChange={(e) => setMaxUrls(Number(e.target.value))}
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {loading ? "Crawling..." : "Run Site Crawl"}
        </button>
      </form>

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {summary && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Pages Crawled</div>
              <div className="text-2xl font-bold">{summary.pagesCrawled}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Health Score</div>
              <div className="text-2xl font-bold text-emerald-400">{summary.healthScore}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Orphan Pages</div>
              <div className="text-2xl font-bold">{summary.graph.orphanPages.length}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="text-xs text-zinc-400">Score Delta</div>
              <div className="text-2xl font-bold">
                {summary.diff ? `${summary.diff.scoreDelta >= 0 ? "+" : ""}${summary.diff.scoreDelta}` : "Baseline"}
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 space-y-2">
              <h2 className="text-sm font-semibold">Canonical Loops &amp; Chains ({summary.graph.canonicalIssues.length})</h2>
              <ul className="text-xs text-zinc-300 space-y-1">
                {summary.graph.canonicalIssues.slice(0, 10).map((c, idx) => (
                  <li key={idx}>
                    [{c.type}] {c.url} → {c.canonicalUrl}
                  </li>
                ))}
                {summary.graph.canonicalIssues.length === 0 && (
                  <li className="text-zinc-500">No canonical loops or chains detected.</li>
                )}
              </ul>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 space-y-2">
              <h2 className="text-sm font-semibold">Hreflang Reciprocity Errors ({summary.graph.hreflangErrors.length})</h2>
              <ul className="text-xs text-zinc-300 space-y-1">
                {summary.graph.hreflangErrors.slice(0, 10).map((h, idx) => (
                  <li key={idx}>
                    [{h.lang}] {h.url} → {h.targetUrl} ({h.reason})
                  </li>
                ))}
                {summary.graph.hreflangErrors.length === 0 && (
                  <li className="text-zinc-500">All crawled hreflang pairs are reciprocal.</li>
                )}
              </ul>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
