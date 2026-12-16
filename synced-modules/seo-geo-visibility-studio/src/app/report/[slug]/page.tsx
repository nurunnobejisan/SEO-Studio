import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  computeSnapshotDeltas,
  getPropertyTrendSummary,
  type SnapshotTrendSummary,
} from '@/db/snapshots';
import { buildDemoReportPayload } from '@/tasks/final-report/sampleData';
import { ReportPageClient } from '@/components/report/ReportPageClient';

function buildDemoTrendFallback(payload: ReturnType<typeof buildDemoReportPayload>): SnapshotTrendSummary {
  const clientSov = payload.aiVisibility.shareOfVoice.find((s) => s.isClient)?.sovPct ?? 28.4;
  const currentVis = payload.aiVisibility.visibilityScorePct;
  const currentSent = payload.aiVisibility.brandSentimentScore ?? 68;
  const currentRd = payload.backlinks.projectEndRefDomains;

  return computeSnapshotDeltas([
    {
      reportDate: '2025-09-01',
      visibilityScorePct: Math.max(5, Math.round((currentVis - 9.4) * 10) / 10),
      shareOfVoicePct: Math.max(5, Math.round((clientSov - 6.2) * 10) / 10),
      brandSentimentScore: Math.max(40, currentSent - 6),
      netRefDomains: Math.max(10, currentRd - 21),
    },
    {
      reportDate: '2025-10-01',
      visibilityScorePct: Math.max(5, Math.round((currentVis - 5.1) * 10) / 10),
      shareOfVoicePct: Math.max(5, Math.round((clientSov - 3.5) * 10) / 10),
      brandSentimentScore: Math.max(40, currentSent - 3),
      netRefDomains: Math.max(10, currentRd - 12),
    },
    {
      reportDate: '2025-11-01',
      visibilityScorePct: Math.max(5, Math.round((currentVis - 2.3) * 10) / 10),
      shareOfVoicePct: Math.max(5, Math.round((clientSov - 1.4) * 10) / 10),
      brandSentimentScore: Math.max(40, currentSent - 1),
      netRefDomains: Math.max(10, currentRd - 5),
    },
    {
      reportDate: '2025-12-01',
      visibilityScorePct: currentVis,
      shareOfVoicePct: clientSov,
      brandSentimentScore: currentSent,
      netRefDomains: currentRd,
    },
  ]);
}

export default async function ReportPage({
  params,
}: {
  params: { slug: string };
}) {
  const demoPayload = buildDemoReportPayload(params.slug);
  let initialPayload = demoPayload;
  let initialTrends: SnapshotTrendSummary | null = null;

  try {
    const dbResult = await getPropertyTrendSummary(params.slug);
    if (dbResult.latestPayload) {
      initialPayload = dbResult.latestPayload;
    }
    if (dbResult.trends.history.length > 0) {
      initialTrends = dbResult.trends;
    }
  } catch {
    // Gracefully fall back if DB is unavailable
  }

  if (!initialTrends && params.slug === 'demo') {
    initialTrends = buildDemoTrendFallback(demoPayload);
  }

  return (
    <div className="min-h-screen bg-[#f8fafc]">
      <header className="no-print glass-nav sticky top-0 z-30 border-b border-slate-200/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-4">
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand hover:bg-brand-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Studio
            </Link>
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand font-display text-xs font-black text-slate-900">
                SGV
              </div>
              <span className="font-display text-sm font-bold text-slate-900">
                Executive SEO/GEO Report
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <ReportPageClient
          slug={params.slug}
          demoPayload={initialPayload}
          initialTrends={initialTrends}
        />
      </main>
    </div>
  );
}
