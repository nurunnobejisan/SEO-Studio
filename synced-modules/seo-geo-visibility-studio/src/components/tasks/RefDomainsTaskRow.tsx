'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { Slide3BacklinkSummary } from '@/tasks/semrush-refdomains/transformer';

export interface TaskLogEntry {
  step: string;
  filename: string;
  timestamp: string;
  detail: string;
}

function downloadBase64Xlsx(base64: string, filename: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function RefDomainsTaskRow({
  propertyName,
  onComplete,
  onLog,
}: {
  propertyName: string;
  onComplete: (summary: Slide3BacklinkSummary) => void;
  onLog: (entry: TaskLogEntry) => void;
}) {
  const [startBacklinks, setStartBacklinks] = useState<string>('');
  const [startRefDomains, setStartRefDomains] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{
    outputFilename: string;
    fileBase64: string;
    summary: Slide3BacklinkSummary;
  } | null>(null);

  async function handleFileUpload(file: File | null) {
    if (!file) return;
    if (!propertyName.trim()) {
      setError('Please select a property in the sidebar before uploading a Referring Domains file.');
      return;
    }

    setLoading(true);
    setError(null);
    setWarnings([]);

    try {
      const formData = new FormData();
      formData.append('propertyName', propertyName);
      formData.append('file', file);
      if (startBacklinks.trim()) formData.append('startBacklinks', startBacklinks.trim());
      if (startRefDomains.trim()) formData.append('startRefDomains', startRefDomains.trim());

      const res = await fetch('/api/tasks/semrush-refdomains', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to process Referring Domains file.');
      }

      setResult({
        outputFilename: data.outputFilename,
        fileBase64: data.fileBase64,
        summary: data.summary,
      });
      setWarnings(data.warnings ?? []);
      onComplete(data.summary);
      onLog({
        step: 'Step 2: Referring Domains',
        filename: data.outputFilename,
        timestamp: new Date().toLocaleTimeString(),
        detail: `${data.summary.projectEndRefDomains} live domains (ascore > 6), ${data.summary.highAuthorityCount20to100} with AS 20–100`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopySummary() {
    if (!result) return;
    await navigator.clipboard.writeText(result.summary.progressAnalysisText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-navy-800 px-2 py-0.5 text-xs font-bold text-white">
              STEP 2
            </span>
            <h3 className="text-base font-bold text-navy-800">
              Semrush Referring Domains &amp; Brand-Safety Crawler
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Filters <code className="rounded bg-slate-100 px-1">ascore &gt; 6</code>, isolates
            in-window Lost Domains, verifies live HTML &amp; redirect brand safety, and computes Slide 3 KPIs.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-700">
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Crawling &amp; Validating...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Upload Ref Domains (.xlsx/.csv)
            </>
          )}
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            disabled={loading}
            onChange={(e) => handleFileUpload(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>

      {/* Optional Project Start Baseline */}
      <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Project Start Backlinks (Optional)
          </label>
          <input
            type="number"
            min={0}
            value={startBacklinks}
            onChange={(e) => setStartBacklinks(e.target.value)}
            placeholder="e.g., 412 (leave blank if unknown)"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Project Start Ref Domains (Optional)
          </label>
          <input
            type="number"
            min={0}
            value={startRefDomains}
            onChange={(e) => setStartRefDomains(e.target.value)}
            placeholder="e.g., 78 (leave blank if unknown)"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
          />
        </div>
      </div>

      {loading && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <ShieldCheck className="h-4 w-4 animate-pulse" />
          Running concurrent HTTP/HTTPS liveness &amp; parked/spam checks (8s timeout per domain)...
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {warnings.map((w) => (
            <p key={w}>• {w}</p>
          ))}
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <FileSpreadsheet className="h-4 w-4" />
              {result.outputFilename}
            </div>
            <button
              type="button"
              onClick={() => downloadBase64Xlsx(result.fileBase64, result.outputFilename)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download .xlsx
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg bg-white p-2.5 shadow-sm">
              <p className="text-slate-400">Live Ref Domains</p>
              <p className="text-base font-bold text-navy-800">
                {result.summary.projectEndRefDomains}
              </p>
            </div>
            <div className="rounded-lg bg-white p-2.5 shadow-sm">
              <p className="text-slate-400">AS 20–100</p>
              <p className="text-base font-bold text-navy-800">
                {result.summary.highAuthorityCount20to100}
              </p>
            </div>
            <div className="rounded-lg bg-white p-2.5 shadow-sm">
              <p className="text-slate-400">Filtered (AS ≤ 6)</p>
              <p className="text-base font-bold text-slate-700">
                {result.summary.excludedLowAscoreCount}
              </p>
            </div>
            <div className="rounded-lg bg-white p-2.5 shadow-sm">
              <p className="text-slate-400">Dead / Unsafe</p>
              <p className="text-base font-bold text-rose-700">
                {result.summary.excludedBadOrDeadCount}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Slide 3 Copy-Ready Progress Analysis
              </span>
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:underline"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copied!' : 'Copy Copywriting'}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {result.summary.progressAnalysisText}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
