'use client';

import React, { useEffect, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import type { SnapshotTrendSummary } from '@/db/snapshots';
import { FinalSeoGeoPayloadSchema } from '@/lib/schemas';
import type { FinalSeoGeoPayload } from '@/tasks/final-report/deckBuilder';
import { InteractiveReportView } from './InteractiveReportView';

export function ReportPageClient({
  slug,
  demoPayload,
  initialTrends = null,
}: {
  slug: string;
  demoPayload: FinalSeoGeoPayload;
  initialTrends?: SnapshotTrendSummary | null;
}) {
  const [activePayload, setActivePayload] = useState<FinalSeoGeoPayload>(demoPayload);
  const [trends, setTrends] = useState<SnapshotTrendSummary | null>(initialTrends);
  const [isStudioSession, setIsStudioSession] = useState(false);

  useEffect(() => {
    try {
      const scoped = localStorage.getItem(`sgv:studio:slug:${slug}`);
      const latest = slug === 'demo' ? localStorage.getItem('sgv:studio:latest') : null;
      const raw = scoped || latest;
      if (raw) {
        const parsed = FinalSeoGeoPayloadSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          setActivePayload(parsed.data);
          setIsStudioSession(true);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/snapshots?slug=${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { trends?: SnapshotTrendSummary } | null) => {
        if (!cancelled && data?.trends && data.trends.history.length > 0) {
          setTrends(data.trends);
        }
      })
      .catch(() => {
        // Ignore network errors
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  function handleResetToDemo() {
    setActivePayload(demoPayload);
    setIsStudioSession(false);
    try {
      localStorage.removeItem(`sgv:studio:slug:${slug}`);
      if (slug === 'demo') localStorage.removeItem('sgv:studio:latest');
    } catch {
      // Ignore storage errors
    }
  }

  return (
    <div className="space-y-6">
      {isStudioSession && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/40 bg-brand-50 px-5 py-3 text-xs text-slate-800">
          <div className="flex items-center gap-2 font-semibold">
            <Sparkles className="h-4 w-4 text-brand-dark" />
            Showing your live Studio session data for {activePayload.propertyName}
          </div>
          <button
            type="button"
            onClick={handleResetToDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Switch to Demo Preset
          </button>
        </div>
      )}

      <InteractiveReportView payload={activePayload} trends={trends} />
    </div>
  );
}
