"use client";

import * as React from "react";

interface CitationLog {
  query: string;
  engine: string;
  citedDomains: string[];
  capturedAt: string;
  provenance: "measured";
}

export default function CitationProbePage() {
  const [logs, setLogs] = React.useState<CitationLog[]>([]);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem("seo-studio:ai-citations");
      if (raw) setLogs(JSON.parse(raw) as CitationLog[]);
    } catch {
      // ignore
    }
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <h1 className="text-xl font-semibold text-text">AI Citation Probe</h1>
        <p className="mt-1 text-xs text-text/70">
          Measured AI search citations captured by the Chrome Extension (never estimated or fabricated).
        </p>

        <div className="mt-4 overflow-x-auto rounded-lg border border-border bg-canvas">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-text/70">
              <tr>
                <th className="px-3 py-2">Query</th>
                <th className="px-3 py-2">Engine</th>
                <th className="px-3 py-2">Cited Domains</th>
                <th className="px-3 py-2">Captured</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-text/60">
                    Not measured yet. Use the Chrome Extension on ChatGPT, Perplexity, or Google AI Overview to log citations.
                  </td>
                </tr>
              ) : (
                logs.map((l, idx) => (
                  <tr key={`${l.capturedAt}-${idx}`}>
                    <td className="px-3 py-2 font-medium text-text">{l.query}</td>
                    <td className="px-3 py-2 text-brand">{l.engine}</td>
                    <td className="px-3 py-2 font-mono text-text/80">{l.citedDomains.join(", ")}</td>
                    <td className="px-3 py-2 font-mono text-text/65">{new Date(l.capturedAt).toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
