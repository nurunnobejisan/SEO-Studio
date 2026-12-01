"use client";

import { useEffect, useState } from "react";

interface Metric {
  entity: string;
  provider: string;
  language: string;
  n_runs: number;
  mention_rate: number;
  first_mention_share: number;
  citation_share: number;
  language_gap: number;
}

interface MetricsResponse {
  run_id?: string;
  metrics: Metric[];
}

export default function AiVisibilityPage() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai-visibility/run", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "run failed");
      setData({ run_id: json.run_id, metrics: json.metrics || [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetch("/api/ai-visibility/metrics")
      .then((r) => r.json())
      .then((j) => setData({ run_id: j.run_id, metrics: j.metrics || [] }))
      .catch(() => {});
  }, []);

  const brands = Array.from(new Set((data?.metrics || []).map((m) => m.entity)));

  return (
    <div className="min-h-screen bg-slate-50 p-6 dark:bg-slate-950">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          AI Visibility — Bangla / English / Banglish
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Measures whether a brand appears and is cited in AI assistant answers.
          N=3 runs per cell; mean reported, never a single run as fact.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            onClick={run}
            disabled={loading}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading ? "Running…" : "Run visibility"}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {data?.run_id && (
          <p className="mt-3 text-xs text-slate-500">Last run: {data.run_id}</p>
        )}

        {/* Leaderboard */}
        <section className="mt-6">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200">
            Leaderboard (mention rate)
          </h2>
          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-100 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2 text-left">Brand</th>
                  <th className="px-3 py-2 text-left">Provider</th>
                  <th className="px-3 py-2 text-left">Lang</th>
                  <th className="px-3 py-2 text-right">Mention</th>
                  <th className="px-3 py-2 text-right">First-mention</th>
                  <th className="px-3 py-2 text-right">Citation</th>
                  <th className="px-3 py-2 text-right">Lang gap</th>
                </tr>
              </thead>
              <tbody>
                {(data?.metrics || []).map((m, i) => (
                  <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2">{m.entity}</td>
                    <td className="px-3 py-2">{m.provider}</td>
                    <td className="px-3 py-2">{m.language}</td>
                    <td className="px-3 py-2 text-right">{m.mention_rate.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{m.first_mention_share.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{m.citation_share.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">{m.language_gap.toFixed(2)}</td>
                  </tr>
                ))}
                {(!data?.metrics || data.metrics.length === 0) && (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                      No data yet. Click &ldquo;Run visibility&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Language gap summary per brand */}
        <section className="mt-6">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200">
            Language gap (bn vs en vs banglish)
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-300">
            {brands.map((b) => {
              const rows = (data?.metrics || []).filter((m) => m.entity === b);
              const gap = rows.length ? Math.max(...rows.map((r) => r.language_gap)) : 0;
              return (
                <li key={b}>
                  {b}: max gap {gap.toFixed(2)}
                </li>
              );
            })}
          </ul>
        </section>

        <p className="mt-6 text-xs text-slate-500">
          Raw answers: data/geo_visibility/runs/. Methodology: docs/ai-visibility-methodology.md.
          SEO Studio never invents a number; unmeasured metrics show &ldquo;not measured&rdquo;.
        </p>
      </div>
    </div>
  );
}
