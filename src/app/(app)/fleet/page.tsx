"use client";

import * as React from "react";
import { Play, Upload } from "lucide-react";

interface FleetRow {
  url: string;
  status: number;
  title: string;
  wordCount: number;
  latencyMs: number;
}

export default function FleetRunnerPage() {
  const [urlsText, setUrlsText] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<FleetRow[]>([]);

  const handleCsv = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.split(",")[0]?.trim())
      .filter((u) => u && /^https?:\/\//i.test(u));
    setUrlsText(lines.slice(0, 250).join("\n"));
  };

  const runFleet = async () => {
    const urls = urlsText
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 250);
    if (urls.length === 0) return;
    setRunning(true);
    setResults([]);
    const out: FleetRow[] = [];
    for (const u of urls) {
      try {
        const res = await fetch("/api/studio-crawl", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: u }),
        });
        if (res.ok) {
          const d = (await res.json()) as {
            httpStatus?: number;
            totalLatencyMs?: number;
            parsed?: { title?: string; fullText?: string };
          };
          out.push({
            url: u,
            status: d.httpStatus ?? 200,
            title: d.parsed?.title || "(missing)",
            wordCount: d.parsed?.fullText ? d.parsed.fullText.split(/\s+/).length : 0,
            latencyMs: d.totalLatencyMs ?? 0,
          });
        } else {
          out.push({ url: u, status: res.status, title: "Error", wordCount: 0, latencyMs: 0 });
        }
      } catch {
        out.push({ url: u, status: 0, title: "Network Error", wordCount: 0, latencyMs: 0 });
      }
      setResults([...out]);
    }
    setRunning(false);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-text">Fleet Batch Runner (Up to 250 URLs)</h1>
            <p className="mt-1 text-xs text-text/70">
              Upload a CSV or paste URLs to run sequential deterministic SEO/GEO crawls.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-text hover:border-brand">
            <Upload className="h-3.5 w-3.5" />
            <span>Upload CSV</span>
            <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => void handleCsv(e.target.files?.[0] ?? null)} />
          </label>
        </div>

        <textarea
          rows={5}
          value={urlsText}
          onChange={(e) => setUrlsText(e.target.value)}
          placeholder="https://example.com&#10;https://example.com/about"
          className="mt-4 w-full rounded-xl border border-border bg-canvas p-3 font-mono text-xs text-text outline-none focus:border-brand"
        />

        <button
          type="button"
          disabled={running}
          onClick={() => void runFleet()}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-brand-fg disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{running ? `Crawling (${results.length})...` : "Run Fleet Audit"}</span>
        </button>
      </div>

      {results.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface p-4">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-text/70">
              <tr>
                <th className="px-3 py-2">URL</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Title</th>
                <th className="px-3 py-2">Words</th>
                <th className="px-3 py-2">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {results.map((r) => (
                <tr key={r.url}>
                  <td className="max-w-[240px] truncate px-3 py-2 font-mono text-text/85">{r.url}</td>
                  <td className="px-3 py-2 font-mono text-text">{r.status}</td>
                  <td className="max-w-[240px] truncate px-3 py-2 text-text/80">{r.title}</td>
                  <td className="px-3 py-2 font-mono text-text/75">{r.wordCount}</td>
                  <td className="px-3 py-2 font-mono text-text/75">{r.latencyMs}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
