"use client";

import * as React from "react";
import Papa from "papaparse";
import { Download, FileSpreadsheet } from "lucide-react";
import {
  mergeSemrushRows,
  type MergedKeywordRow,
  type SearchIntent,
} from "@/core/reports/semrush-merger";

export default function SemrushMergerPage() {
  const [domain, setDomain] = React.useState("example.com");
  const [rows, setRows] = React.useState<MergedKeywordRow[]>([]);
  const [intentFilter, setIntentFilter] = React.useState<SearchIntent | "All">("All");
  const [exporting, setExporting] = React.useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const rawRows: Array<{
      keyword: string;
      position: number;
      previousPosition?: number | null;
      url?: string;
      sourceFile: string;
    }> = [];

    for (const file of Array.from(files)) {
      const text = await file.text();
      const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
      for (const r of parsed.data) {
        const kw = r["Keyword"] ?? r["keyword"] ?? r["Query"] ?? "";
        const pos = Number(r["Position"] ?? r["position"] ?? r["Rank"] ?? 0);
        const prev = r["Previous position"] ? Number(r["Previous position"]) : null;
        const url = r["URL"] ?? r["url"] ?? r["Landing Page"] ?? "";
        if (kw && pos > 0) {
          rawRows.push({ keyword: kw, position: pos, previousPosition: prev, url, sourceFile: file.name });
        }
      }
    }
    setRows(mergeSemrushRows(rawRows));
  };

  const filtered = rows.filter((r) => intentFilter === "All" || r.intent === intentFilter);

  const downloadPptx = async () => {
    setExporting(true);
    try {
      const res = await fetch("/api/reports/visibility-pptx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, rows: filtered }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${domain}-visibility.pptx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-text">Semrush CSV Merger &amp; PPTX Builder</h1>
            <p className="mt-1 text-xs text-text/70">
              Upload multiple Semrush CSV exports to deduplicate keywords, cluster search intent, and export an executive PPTX deck.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="Client domain"
              aria-label="Client domain"
              className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs text-text"
            />
            <button
              type="button"
              disabled={rows.length === 0 || exporting}
              onClick={() => void downloadPptx()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-medium text-brand-fg disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? "Building..." : "Export PPTX"}</span>
            </button>
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-canvas p-8 text-center transition hover:border-brand">
          <FileSpreadsheet className="h-7 w-7 text-brand" />
          <span className="mt-2 text-sm font-medium text-text">Drop or select multiple Semrush CSV files</span>
          <input
            type="file"
            accept=".csv"
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </label>
      </div>

      {rows.length > 0 ? (
        <div className="rounded-xl border border-border bg-surface p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text">{filtered.length} merged keywords (Measured)</span>
            <div className="flex flex-wrap gap-1.5">
              {(["All", "Informational", "Commercial", "Transactional", "Navigational", "Local/Bangla"] as const).map(
                (intent) => (
                  <button
                    key={intent}
                    type="button"
                    onClick={() => setIntentFilter(intent)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                      intentFilter === intent
                        ? "bg-brand text-brand-fg"
                        : "border border-border bg-canvas text-text/75"
                    }`}
                  >
                    {intent}
                  </button>
                )
              )}
            </div>
          </div>
          <div className="max-h-96 overflow-auto rounded-lg border border-border bg-canvas">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface/60 text-text/70">
                <tr>
                  <th className="px-3 py-2">Keyword</th>
                  <th className="px-3 py-2">Pos</th>
                  <th className="px-3 py-2">Intent</th>
                  <th className="px-3 py-2">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.slice(0, 100).map((r) => (
                  <tr key={r.keyword}>
                    <td className="px-3 py-1.5 font-medium text-text">{r.keyword}</td>
                    <td className="px-3 py-1.5 font-mono text-text">{r.position}</td>
                    <td className="px-3 py-1.5 text-brand">{r.intent}</td>
                    <td className="px-3 py-1.5 text-text/65">{r.sourceFile}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
