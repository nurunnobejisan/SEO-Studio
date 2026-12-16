'use client';

import React, { useRef, useState } from 'react';
import {
  Check,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  X,
  ZoomIn,
} from 'lucide-react';
import { AiVisibilitySummary, normalizeShareOfVoice } from '@/tasks/ai-visibility/transformer';

export interface UploadedAiPreviewItem {
  id: string;
  name: string;
  type: string;
  previewUrl?: string;
  width?: number;
  height?: number;
}

export interface SlideImageAssignments {
  slide4: string | null;
  slide5: string | null;
  slide6: string | null;
}

function formatSovLines(entries: AiVisibilitySummary['shareOfVoice']): string {
  return entries.map((e) => `${e.hotelName}, ${e.sovPct}${e.isClient ? ', client' : ''}`).join('\n');
}

function formatDomainLines(entries: AiVisibilitySummary['top10CitedDomains']): string {
  return entries.map((d) => `${d.domain}, ${d.citations}`).join('\n');
}

function formatTopicLines(entries: AiVisibilitySummary['topicScores']): string {
  return entries.map((t) => `${t.topic}, ${t.visibilityPct}`).join('\n');
}

export function AiMediaInspector({
  items,
  selectedSlideImages,
  onAssignSlideImage,
  summary,
  extractedTextPreview,
  addingMore,
  onAddMoreFiles,
  onSaveSummary,
}: {
  items: UploadedAiPreviewItem[];
  selectedSlideImages: SlideImageAssignments;
  onAssignSlideImage: (slot: keyof SlideImageAssignments, id: string | null) => void;
  summary: AiVisibilitySummary;
  extractedTextPreview?: string;
  addingMore?: boolean;
  onAddMoreFiles: (files: File[]) => void;
  onSaveSummary: (updated: AiVisibilitySummary) => Promise<void>;
}) {
  const addInputRef = useRef<HTMLInputElement | null>(null);

  const [visibilityPct, setVisibilityPct] = useState(String(summary.visibilityScorePct));
  const [sentiment, setSentiment] = useState(
    summary.brandSentimentScore !== null ? String(summary.brandSentimentScore) : ''
  );
  const [mentions, setMentions] = useState(String(summary.brandMentions));
  const [pagesCited, setPagesCited] = useState(String(summary.pagesCited));
  const [sovText, setSovText] = useState(() => formatSovLines(summary.shareOfVoice));
  const [domainsText, setDomainsText] = useState(() => formatDomainLines(summary.top10CitedDomains));
  const [topicsText, setTopicsText] = useState(() => formatTopicLines(summary.topicScores));

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  React.useEffect(() => {
    setVisibilityPct(String(summary.visibilityScorePct));
    setSentiment(summary.brandSentimentScore !== null ? String(summary.brandSentimentScore) : '');
    setMentions(String(summary.brandMentions));
    setPagesCited(String(summary.pagesCited));
    setSovText(formatSovLines(summary.shareOfVoice));
    setDomainsText(formatDomainLines(summary.top10CitedDomains));
    setTopicsText(formatTopicLines(summary.topicScores));
  }, [summary]);

  if (items.length === 0) return null;

  async function handleApplyEdits() {
    setSaving(true);
    setSavedToast(false);
    try {
      const parsedSov = sovText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [hotelRaw, valRaw, flagRaw] = line.split(',').map((s) => s.trim());
          const num = Number(String(valRaw ?? '').replace(/%/g, ''));
          return hotelRaw && Number.isFinite(num)
            ? {
                hotelName: hotelRaw,
                mentions: num,
                isClient: Boolean(flagRaw && /client|yes|true/i.test(flagRaw)),
              }
            : null;
        })
        .filter((x): x is { hotelName: string; mentions: number; isClient: boolean } => x !== null);

      const parsedDomains = domainsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [dom, countRaw] = line.split(',').map((s) => s.trim());
          const citations = Number(countRaw ?? 1);
          return dom ? { domain: dom, citations: Number.isFinite(citations) ? citations : 1 } : null;
        })
        .filter((x): x is { domain: string; citations: number } => x !== null)
        .slice(0, 10);

      const parsedTopics = topicsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [topic, pctRaw] = line.split(',').map((s) => s.trim());
          const visibilityPctVal = Number(String(pctRaw ?? '').replace(/%/g, ''));
          return topic && Number.isFinite(visibilityPctVal)
            ? { topic, visibilityPct: visibilityPctVal }
            : null;
        })
        .filter((x): x is { topic: string; visibilityPct: number } => x !== null);

      const updated: AiVisibilitySummary = {
        ...summary,
        visibilityScorePct: Number(visibilityPct) || 0,
        brandSentimentScore: sentiment.trim() ? Number(sentiment) : null,
        brandMentions: Number(mentions) || 0,
        pagesCited: Number(pagesCited) || 0,
        shareOfVoice: parsedSov.length > 0 ? normalizeShareOfVoice(parsedSov) : [],
        top10CitedDomains: parsedDomains,
        topicScores: parsedTopics,
      };
      await onSaveSummary(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mb-8 rounded-2xl border-2 border-purple-200/80 bg-purple-50/40 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-purple-600">
              Step 03 Inspector
            </span>
            <h3 className="font-display text-base font-bold text-slate-900">
              Uploaded Sources &amp; Slides 4–6 Verification
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-purple-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-purple-700">
              {items.length} File{items.length > 1 ? 's' : ''} Merged
            </span>
            <button
              type="button"
              disabled={addingMore}
              onClick={() => addInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 font-display text-[11px] font-bold text-brand hover:bg-slate-800 disabled:opacity-60"
            >
              {addingMore ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Plus className="h-3 w-3" />
              )}
              Add More Files
            </button>
            <input
              ref={addInputRef}
              type="file"
              accept=".pdf,image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                if (picked.length > 0) onAddMoreFiles(picked);
                if (addInputRef.current) addInputRef.current.value = '';
              }}
            />
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Left: Uploaded Screenshot Thumbnails & PDF Badges */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-700">
              Uploaded Screenshots / PDFs / Sheets
            </p>
            <div className="grid grid-cols-2 gap-3">
              {items.map((item, idx) => (
                <div
                  key={`${item.name}-${idx}`}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                >
                  {item.previewUrl ? (
                    <button
                      type="button"
                      onClick={() => setZoomUrl(item.previewUrl!)}
                      className="group relative block h-32 w-full bg-slate-100"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                      <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-white">
                        <ZoomIn className="h-3 w-3" /> Zoom
                      </span>
                    </button>
                  ) : (
                    <div className="flex h-32 flex-col items-center justify-center bg-slate-50 text-slate-500">
                      {item.name.toLowerCase().endsWith('.pdf') ? (
                        <FileText className="h-8 w-8 text-rose-500" />
                      ) : (
                        <ImageIcon className="h-8 w-8 text-purple-500" />
                      )}
                      <span className="mt-1.5 text-[11px] font-semibold uppercase">
                        {item.name.split('.').pop()}
                      </span>
                    </div>
                  )}
                  <div className="space-y-1.5 border-t border-slate-100 px-2.5 py-2">
                    <div className="truncate text-[11px] font-medium text-slate-700" title={item.name}>
                      {item.name}
                    </div>
                    {item.previewUrl && (
                      <div className="flex flex-wrap items-center gap-1">
                        {(['slide4', 'slide5', 'slide6'] as const).map((slot, sIdx) => {
                          const slideNum = sIdx + 4;
                          const isActive = selectedSlideImages[slot] === item.id;
                          return (
                            <button
                              key={slot}
                              type="button"
                              onClick={() =>
                                onAssignSlideImage(slot, isActive ? null : item.id)
                              }
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                                isActive
                                  ? 'bg-[#4E2D82] text-white shadow-sm'
                                  : 'bg-slate-100 text-slate-600 hover:bg-purple-100 hover:text-[#4E2D82]'
                              }`}
                            >
                              {isActive ? `✓ Slide ${slideNum}` : `Slide ${slideNum}`}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {extractedTextPreview && (
              <details className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-700">
                  View OCR / PDF Extracted Text
                </summary>
                <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-slate-500">
                  {extractedTextPreview}
                </pre>
              </details>
            )}
          </div>

          {/* Right: Verify & Confirm Slides 4, 5, and 6 */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Verify &amp; Edit Slides 4–6 Metrics
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Adjust any metric directly against your uploaded screenshots before rebuilding{' '}
                <code>.xlsx</code> and <code>.pptx</code>.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Slide 4 • Visibility (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={visibilityPct}
                  onChange={(e) => setVisibilityPct(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Slide 4 • Sentiment (0–100)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={sentiment}
                  placeholder="Blank if not shown"
                  onChange={(e) => setSentiment(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Slide 4 • Brand Mentions
                </label>
                <input
                  type="number"
                  value={mentions}
                  onChange={(e) => setMentions(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Slide 4 • Pages Cited
                </label>
                <input
                  type="number"
                  value={pagesCited}
                  onChange={(e) => setPagesCited(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Slide 5 • Share of Voice (Hotel, %)
                </label>
                <textarea
                  rows={3}
                  value={sovText}
                  onChange={(e) => setSovText(e.target.value)}
                  placeholder="My Hotel, 34, client&#10;Competitor A, 41"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono text-[11px] text-slate-800 focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  Slide 5 • Cited Domains (domain, count)
                </label>
                <textarea
                  rows={3}
                  value={domainsText}
                  onChange={(e) => setDomainsText(e.target.value)}
                  placeholder="tripadvisor.com, 38&#10;reddit.com, 19"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono text-[11px] text-slate-800 focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Slide 6 • Topic Visibility (Topic Name, %)
              </label>
              <textarea
                rows={3}
                value={topicsText}
                onChange={(e) => setTopicsText(e.target.value)}
                placeholder="Extended Stay Suites, 58&#10;Breakfast & Amenities, 44"
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono text-[11px] text-slate-800 focus:border-brand focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <span className="text-[11px] text-slate-400">
                Updates Slide 4–6 preview &amp; .pptx
              </span>
              <button
                type="button"
                onClick={handleApplyEdits}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 font-display text-xs font-bold text-brand hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : savedToast ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {savedToast ? 'Slides 4–6 Updated!' : 'Apply to Slides 4–6'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox for full screenshot inspection */}
      {zoomUrl && (
        <div
          onClick={() => setZoomUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-6 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setZoomUrl(null)}
            className="absolute top-5 right-5 rounded-full bg-white p-2 text-slate-800 shadow"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoomUrl}
            alt="Zoomed screenshot"
            className="max-h-[90vh] max-w-[92vw] rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
