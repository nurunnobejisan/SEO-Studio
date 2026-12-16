'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Presentation,
  Upload,
  X,
} from 'lucide-react';
import type { Slide2KeywordSummary } from '@/tasks/semrush-positions/transformer';
import type { AiVisibilitySummary } from '@/tasks/ai-visibility/transformer';
import type { FinalSeoGeoPayload } from '@/tasks/final-report/deckBuilder';
import type { TaskLogEntry } from './RefDomainsTaskRow';
import { InteractiveReportView } from '@/components/report/InteractiveReportView';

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

export function PositionsTaskRow({
  propertyName,
  onComplete,
  onLog,
}: {
  propertyName: string;
  onComplete: (summary: Slide2KeywordSummary) => void;
  onLog: (entry: TaskLogEntry) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    outputFilename: string;
    fileBase64: string;
    summary: Slide2KeywordSummary;
  } | null>(null);

  async function handleFileUpload(file: File | null) {
    if (!file) return;
    if (!propertyName.trim()) {
      setError('Please select a property in the sidebar before uploading an Organic Positions file.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('propertyName', propertyName);
      formData.append('file', file);

      const res = await fetch('/api/tasks/semrush-positions', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to process Organic Positions.');

      setResult(data);
      onComplete(data.summary);
      onLog({
        step: 'Step 1: Organic Positions',
        filename: data.outputFilename,
        timestamp: new Date().toLocaleTimeString(),
        detail: `${data.summary.totalTrackedKeywords} keywords (${data.summary.topKeywords.length} Slide 2 picks)`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-navy-800 px-2 py-0.5 text-xs font-bold text-white">
              STEP 1
            </span>
            <h3 className="text-base font-bold text-navy-800">
              Semrush Organic Positions Cleaner
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Extracts Top 8–11 gained keywords for Slide 2 and generates{' '}
            <code className="rounded bg-slate-100 px-1">{'{Property} - Organic Positions.xlsx'}</code>.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-700">
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Upload Positions (.xlsx/.csv)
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

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <FileSpreadsheet className="h-4 w-4" />
            <span>{result.outputFilename}</span>
            <span className="font-normal text-slate-600">
              ({result.summary.improvedKeywordsCount} improved / {result.summary.totalTrackedKeywords} total)
            </span>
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
      )}
    </div>
  );
}

export function AiVisibilityTaskRow({
  propertyName,
  onComplete,
  onLog,
}: {
  propertyName: string;
  onComplete: (summary: AiVisibilitySummary) => void;
  onLog: (entry: TaskLogEntry) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    outputFilename: string;
    fileBase64: string;
    summary: AiVisibilitySummary;
  } | null>(null);

  async function handleFileUpload(file: File | null) {
    if (!file) return;
    if (!propertyName.trim()) {
      setError('Please select a property in the sidebar before uploading an AI Visibility file.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('propertyName', propertyName);
      formData.append('file', file);

      const res = await fetch('/api/tasks/ai-visibility', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to process AI Visibility file.');

      setResult(data);
      onComplete(data.summary);
      onLog({
        step: 'Step 3: AI Visibility Metrics',
        filename: data.outputFilename,
        timestamp: new Date().toLocaleTimeString(),
        detail: `Visibility ${data.summary.visibilityScorePct}%, ${data.summary.brandMentions} mentions, ${data.summary.pagesCited} cited URLs`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-navy-800 px-2 py-0.5 text-xs font-bold text-white">
              STEP 3
            </span>
            <h3 className="text-base font-bold text-navy-800">
              AI Visibility (GEO) Metrics Processor
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Computes Visibility Score (&gt;30% target), Sentiment (50 baseline), SOV 100%, Top 10
            Cited Domains, and Topic Scores for Slides 4–6.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-700">
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Upload AI Visibility (.xlsx/.csv)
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

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <FileSpreadsheet className="h-4 w-4" />
            <span>{result.outputFilename}</span>
            <span className="font-normal text-slate-600">
              (Visibility: {result.summary.visibilityScorePct}%, Mentions: {result.summary.brandMentions})
            </span>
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
      )}
    </div>
  );
}

export function FinalReportTaskRow({
  payload,
  onLog,
}: {
  payload: FinalSeoGeoPayload;
  onLog: (entry: TaskLogEntry) => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDownloadDeck() {
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch('/api/tasks/final-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate PPTX.');
      }
      const blob = await res.blob();
      const filename =
        res.headers.get('X-Output-Filename') ||
        `${payload.propertyName} - Final SEO-GEO Analysis Report.pptx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      onLog({
        step: 'Step 4: Final 6-Slide Deck',
        filename,
        timestamp: new Date().toLocaleTimeString(),
        detail: 'Exported 6-slide PPTX presentation',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <div className="rounded-2xl border-2 border-navy-800/20 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-sky-700 px-2 py-0.5 text-xs font-bold text-white">
                STEP 4
              </span>
              <h3 className="text-base font-bold text-navy-800">
                Visual 6-Slide Final SEO/GEO Analysis Report
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Combines Steps 1–3 into the standardized 6-slide executive PowerPoint deck and
              interactive web preview.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 px-3.5 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-50"
            >
              <Eye className="h-4 w-4" />
              Live Visual Preview
            </button>
            <button
              type="button"
              onClick={handleDownloadDeck}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy-800 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-700 disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Presentation className="h-4 w-4" />
              )}
              {downloading ? 'Building PPTX...' : 'Export .pptx Deck'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </div>

      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="relative max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-slate-50 p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              aria-label="Close preview"
              className="no-print sticky top-0 z-10 float-right rounded-full bg-white p-2 text-slate-600 shadow hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            <InteractiveReportView payload={payload} compact />
          </div>
        </div>
      )}
    </>
  );
}
