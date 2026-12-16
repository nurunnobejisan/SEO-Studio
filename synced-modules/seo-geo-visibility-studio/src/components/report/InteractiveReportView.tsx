'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Printer, ExternalLink, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  AnimatedNumber,
  FadeInUp,
  SpotlightCard,
} from '@/components/motion/MotionPrimitives';
import type { SnapshotTrendSummary } from '@/db/snapshots';
import {
  classifyHospitalityUrl,
  summarizeChannelCitations,
} from '@/lib/hospitality-classifier';
import type { FinalSeoGeoPayload } from '@/tasks/final-report/deckBuilder';
import {
  BacklinkGrowthChart,
  DeltaBadge,
  KeywordRankDistributionBar,
  SentimentGauge,
  ShareOfVoiceDonut,
  TopicVisibilityBarChart,
  TrendSparkline,
} from '@/components/charts/ReportVisualizations';

function SlideHeader({
  title,
  slideNumber,
  badgeLabel,
  accentColor = '#4E1E84',
}: {
  title: string;
  slideNumber: number;
  badgeLabel?: string;
  accentColor?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-4">
      <h2 className="font-display text-xl font-bold md:text-2xl" style={{ color: accentColor }}>
        {title}
      </h2>
      <div className="flex items-center gap-2.5">
        {badgeLabel && (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1 text-xs font-semibold"
            style={{ color: accentColor }}
          >
            <ExternalLink className="h-3.5 w-3.5 text-teal-600" />
            {badgeLabel}
          </span>
        )}
        <span
          aria-label={`Slide ${slideNumber}`}
          className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-slate-400/70 bg-slate-100 font-display text-xs font-bold text-slate-600"
        >
          {slideNumber}
        </span>
      </div>
    </div>
  );
}

export function InteractiveReportView({
  payload,
  compact = false,
  trends = null,
}: {
  payload: FinalSeoGeoPayload;
  compact?: boolean;
  trends?: SnapshotTrendSummary | null;
}) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const channelBreakdown =
    payload.aiVisibility.channelBreakdown ??
    summarizeChannelCitations(payload.aiVisibility.top10CitedDomains, {
      propertyName: payload.propertyName,
    });
  const clientSovEntry = payload.aiVisibility.shareOfVoice.find((s) => s.isClient);
  const brandPrimary = payload.agencyBranding?.primaryColor
    ? payload.agencyBranding.primaryColor.startsWith('#')
      ? payload.agencyBranding.primaryColor
      : `#${payload.agencyBranding.primaryColor}`
    : '#4E2D82';
  const agencyName = payload.agencyBranding?.agencyName?.trim() || null;
  const agencyLogoUrl = payload.agencyBranding?.logoUrl?.trim() || null;
  const compSetRows =
    payload.aiVisibility.compSetBenchmarks && payload.aiVisibility.compSetBenchmarks.length > 0
      ? payload.aiVisibility.compSetBenchmarks
      : payload.aiVisibility.shareOfVoice.map((s) => ({
          hotelName: s.hotelName,
          isClient: s.isClient,
          mentions: 0,
          sovPct: s.sovPct,
          sentimentScore: s.isClient ? payload.aiVisibility.brandSentimentScore : null,
        }));

  async function handleDownloadPptx() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch('/api/tasks/final-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const rawText = await res.text();
        let errMsg = 'Failed to export PPTX.';
        try {
          const parsed = JSON.parse(rawText) as { error?: string };
          if (parsed.error) errMsg = parsed.error;
        } catch {
          if (rawText) errMsg = rawText.slice(0, 180);
        }
        throw new Error(errMsg);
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
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Executive Action Toolbar */}
      <div
        className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/15 px-6 py-4 text-white shadow-lg"
        style={{ backgroundColor: brandPrimary }}
      >
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-wider text-lime-300">
            6-Slide Executive Deliverable
          </p>
          <h2 className="font-display text-base font-bold text-white">{payload.propertyName}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadPptx}
            disabled={downloading}
            className="shimmer-cta inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 font-display text-xs font-bold text-slate-900 shadow-glow transition hover:bg-brand-light disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {downloading ? 'Generating Deck...' : 'Download .pptx'}
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="no-print rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {downloadError}
        </div>
      )}

      {/* Month-over-Month Historical Trend Strip */}
      {trends && trends.history.length > 0 && (
        <FadeInUp>
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <p className="font-display text-[11px] font-bold uppercase tracking-wider text-[#4E2D82]">
                  Historical Snapshot Comparison
                </p>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Month-over-Month Performance Trends
                </h2>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                {trends.previousDate
                  ? `${trends.previousDate} → ${trends.latestDate}`
                  : `Latest snapshot: ${trends.latestDate}`}
              </span>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SpotlightCard className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Visibility Score
                  </span>
                  <DeltaBadge delta={trends.visibilityScore.delta} suffix="%" />
                </div>
                <p className="mt-1.5 font-display text-2xl font-extrabold text-slate-900">
                  <AnimatedNumber value={payload.aiVisibility.visibilityScorePct} decimals={1} suffix="%" />
                </p>
                <div className="mt-2">
                  <TrendSparkline
                    values={trends.history.map((h) => h.visibilityScorePct)}
                    color="#4E2D82"
                    baseline={30}
                  />
                </div>
              </SpotlightCard>

              <SpotlightCard
                spotlightColor="rgba(13, 148, 136, 0.14)"
                className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Share of Voice
                  </span>
                  <DeltaBadge delta={trends.shareOfVoice.delta} suffix="%" />
                </div>
                <p className="mt-1.5 font-display text-2xl font-extrabold text-slate-900">
                  {clientSovEntry ? (
                    <AnimatedNumber value={clientSovEntry.sovPct} decimals={1} suffix="%" />
                  ) : (
                    '—'
                  )}
                </p>
                <div className="mt-2">
                  <TrendSparkline
                    values={trends.history.map((h) => h.shareOfVoicePct)}
                    color="#0D9488"
                  />
                </div>
              </SpotlightCard>

              <SpotlightCard
                spotlightColor="rgba(101, 163, 13, 0.14)"
                className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Brand Sentiment
                  </span>
                  <DeltaBadge delta={trends.brandSentiment.delta} />
                </div>
                <p className="mt-1.5 font-display text-2xl font-extrabold text-slate-900">
                  {payload.aiVisibility.brandSentimentScore !== null ? (
                    <AnimatedNumber value={payload.aiVisibility.brandSentimentScore} decimals={0} />
                  ) : (
                    '—'
                  )}
                </p>
                <div className="mt-2">
                  <TrendSparkline
                    values={trends.history.map((h) => h.brandSentimentScore)}
                    color="#65A30D"
                    baseline={50}
                  />
                </div>
                <p className="mt-0.5 text-[10px] text-slate-400">Dashed line = 50 neutral baseline</p>
              </SpotlightCard>

              <SpotlightCard
                spotlightColor="rgba(37, 99, 235, 0.14)"
                className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Net Ref Domains
                  </span>
                  <DeltaBadge delta={trends.netRefDomains.delta} />
                </div>
                <p className="mt-1.5 font-display text-2xl font-extrabold text-slate-900">
                  <AnimatedNumber value={payload.backlinks.projectEndRefDomains} decimals={0} />
                </p>
                <div className="mt-2">
                  <TrendSparkline
                    values={trends.history.map((h) => h.netRefDomains)}
                    color="#2563EB"
                  />
                </div>
              </SpotlightCard>
            </div>
          </section>
        </FadeInUp>
      )}

      {/* Slide 1: Cover */}
      <section
        className="print-break relative overflow-hidden rounded-3xl border p-8 text-white shadow-card md:p-12"
        style={{ backgroundColor: brandPrimary, borderColor: brandPrimary }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full border-[18px] border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 left-8 h-40 w-40 rounded-full border-[12px] border-lime-400/20"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <p className="font-display text-xs font-bold uppercase tracking-widest text-lime-300">
            Slide 01 • Executive Cover {agencyName ? `• ${agencyName}` : ''}
          </p>
          {agencyLogoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={agencyLogoUrl}
              alt={agencyName || 'Agency Logo'}
              className="h-9 max-w-[160px] rounded-lg bg-white/95 object-contain px-2.5 py-1 shadow-sm"
            />
          )}
        </div>
        <h1
          className={`relative mt-4 font-display font-extrabold tracking-tight text-white ${
            compact ? 'text-2xl' : 'text-3xl md:text-4xl'
          }`}
        >
          {payload.propertyName}
        </h1>
        <p className="relative mt-2 font-display text-lg font-medium text-purple-100 md:text-2xl">
          Final SEO/GEO Analysis Report
        </p>
        <div className="relative mt-5 h-1.5 w-28 rounded-full bg-[#8DC63F]" />
        <p className="relative mt-6 text-xs text-purple-200">
          Organic Search • Backlinking &amp; Authority • AI Visibility (ChatGPT, Perplexity, Gemini,
          AI Overviews)
        </p>
      </section>

      {/* Slide 2: Total Keyword Ranking Summary */}
      <section className="print-break relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 pb-8 shadow-card md:p-8 md:pb-10">
        <SlideHeader
          title="Total Keyword Ranking Summary"
          slideNumber={2}
          badgeLabel={`${payload.propertyName} - Organic Positions.xlsx`}
        />

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div className="rounded-xl border-2 border-[#4E2D82] bg-white p-5 text-sm leading-relaxed text-slate-800">
              <p>
                Part of the benefit of any SEO strategy project is getting more attention to a website
                through all of the changes being done. This attracts the search engines to re-spider
                the site multiple times during the project. The result can be rankings for keywords
                and topics we did not focus on, but the spiders picked up to our benefit.
              </p>
              <p className="mt-3">
                These are the top keyword performers as of the end of our project. For a full list of
                all keyword rankings, refer to the attached Organic Positions deliverable.
              </p>
            </div>
            <p className="font-display text-sm font-bold text-teal-600 underline">
              Full Keyword Ranking List
            </p>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {payload.rankBuckets && <KeywordRankDistributionBar buckets={payload.rankBuckets} />}

            <div className="overflow-x-auto rounded-xl border border-slate-300">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-[#CCCCCC] text-slate-900">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-display text-xs font-bold">
                      Top Keywords Gained
                    </th>
                    <th className="px-4 py-2.5 text-center font-display text-xs font-bold">
                      Ranking
                    </th>
                    <th className="px-4 py-2.5 text-center font-display text-xs font-bold">
                      Search Volume
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {payload.topKeywords.slice(0, 10).map((k, idx) => (
                    <tr key={`${k.keyword}-${idx}`}>
                      <td className="px-4 py-2 font-medium text-slate-800">{k.keyword}</td>
                      <td className="px-4 py-2 text-center font-semibold text-slate-900">
                        {k.ranking}
                      </td>
                      <td className="px-4 py-2 text-center text-slate-700">
                        {k.volume !== null ? k.volume.toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                  {payload.topKeywords.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-6 text-center text-slate-400">
                        Upload Step 1 Organic Positions export to populate Top Keywords Gained.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Slide 3: Backlinking & Referring Domains */}
      <section className="print-break relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 pb-8 shadow-card md:p-8 md:pb-10">
        <SlideHeader
          title="Backlinking & Referring Domains"
          slideNumber={3}
          badgeLabel={`${payload.propertyName} - Referring Domains.xlsx`}
        />

        <div className="mt-5 rounded-2xl border border-purple-200 bg-purple-50/40 p-4 text-sm leading-relaxed text-slate-800">
          <span className="font-display font-bold text-slate-900">Progress Analysis: </span>
          {payload.backlinks.progressAnalysisText}
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-display text-xs font-bold text-[#4E2D82]">
              New Referring Domains:
            </h3>
            <ul className="mt-2.5 space-y-1 text-sm text-slate-700">
              {payload.backlinks.topNewReferringDomains.length > 0 ? (
                payload.backlinks.topNewReferringDomains.map((d) => <li key={d}>{d}</li>)
              ) : (
                <li className="italic text-slate-400">None identified</li>
              )}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-display text-xs font-bold text-[#4E2D82]">
              Lost Referring Domains:
            </h3>
            <ul className="mt-2.5 space-y-1 text-sm text-slate-700">
              {payload.backlinks.topLostReferringDomains2025.length > 0 ? (
                payload.backlinks.topLostReferringDomains2025.map((d) => <li key={d}>{d}</li>)
              ) : (
                <li className="italic text-slate-400">None identified</li>
              )}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-display text-xs font-bold text-[#4E2D82]">
              Backlinks Gained/Lost:
            </h3>
            <dl className="mt-2.5 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">Project Start:</dt>
                <dd className="font-medium text-slate-900">
                  {payload.backlinks.projectStartBacklinks ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Project End:</dt>
                <dd className="font-medium text-slate-900">
                  {payload.backlinks.projectEndBacklinks ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between font-bold text-[#274E13]">
                <dt>Gain:</dt>
                <dd>{payload.backlinks.backlinksGain ?? '—'}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="mt-6 grid items-center gap-6 md:grid-cols-2">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-[#CCCCCC] text-slate-900">
                <tr>
                  <th className="px-4 py-2 text-left font-display text-xs font-bold">Metric</th>
                  <th className="px-4 py-2 text-right font-display text-xs font-bold">Backlinks</th>
                  <th className="px-4 py-2 text-right font-display text-xs font-bold">
                    Ref Domains
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-2 text-slate-600">Project Start</td>
                  <td className="px-4 py-2 text-right font-medium">
                    {payload.backlinks.projectStartBacklinks ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-medium">
                    {payload.backlinks.projectStartRefDomains ?? '—'}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-slate-600">Project End (ascore &gt; 6)</td>
                  <td className="px-4 py-2 text-right font-medium">
                    {payload.backlinks.projectEndBacklinks ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-medium">
                    {payload.backlinks.projectEndRefDomains}
                  </td>
                </tr>
                <tr className="bg-purple-50/70 font-bold text-slate-900">
                  <td className="px-4 py-2">Gain</td>
                  <td className="px-4 py-2 text-right">{payload.backlinks.backlinksGain ?? '—'}</td>
                  <td className="px-4 py-2 text-right">{payload.backlinks.refDomainsGain ?? '—'}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-slate-600">Authority Score 20–100</td>
                  <td colSpan={2} className="px-4 py-2 text-right font-bold text-emerald-700">
                    {payload.backlinks.highAuthorityCount20to100} domains
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <BacklinkGrowthChart
            startBacklinks={payload.backlinks.projectStartBacklinks}
            endBacklinks={payload.backlinks.projectEndBacklinks}
            startRefDomains={payload.backlinks.projectStartRefDomains}
            endRefDomains={payload.backlinks.projectEndRefDomains}
          />
        </div>
      </section>

      {/* Slide 4: AI Visibility Progress */}
      <section className="print-break relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 pb-8 shadow-card md:p-8 md:pb-10">
        <SlideHeader title="AI Visibility Progress" slideNumber={4} />

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {payload.aiVisibility.slide4Image?.dataUrl ? (
              <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={payload.aiVisibility.slide4Image.dataUrl}
                  alt="AI Visibility Progress Dashboard"
                  className="mx-auto max-h-[460px] w-full rounded-xl object-contain"
                />
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Visibility Score
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                  {payload.aiVisibility.visibilityScorePct}%
                </p>
                <div className="mt-1 flex items-center gap-1 text-[11px]">
                  {payload.aiVisibility.visibilityScorePct > 30 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> &gt;30% target
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <AlertTriangle className="h-3 w-3" /> Target: &gt;30%
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Brand Sentiment
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                  {payload.aiVisibility.brandSentimentScore !== null
                    ? payload.aiVisibility.brandSentimentScore
                    : '—'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">50 = factual neutral</p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Brand Mentions
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                  {payload.aiVisibility.brandMentions}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">Across 4 AI platforms</p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Pages Cited
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                  {payload.aiVisibility.pagesCited}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">Unique URLs cited</p>
              </div>
            </div>

            {/* Direct vs. OTA AI Citation Share KPI Card */}
            <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4E2D82]">
                    Direct vs. OTA AI Citation Share
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    How often AI platforms cite your official domain vs. OTAs &amp; third-party media
                  </p>
                </div>
                <span className="rounded-full bg-white px-3 py-1 font-display text-xs font-extrabold text-[#4E2D82] shadow-sm">
                  Direct Share: {channelBreakdown.directVsOtaSharePct.toFixed(1)}% vs OTA
                </span>
              </div>

              <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-slate-200">
                {channelBreakdown.brandDirectPct > 0 && (
                  <motion.div
                    initial={{ width: 0 }}
                    whileInView={{ width: `${channelBreakdown.brandDirectPct}%` }}
                    viewport={{ once: true }}
                    transition={{ type: 'spring', stiffness: 120, damping: 22 }}
                    className="bg-emerald-500"
                    title={`Brand Direct: ${channelBreakdown.brandDirectPct}%`}
                  />
                )}
                {channelBreakdown.otaPct > 0 && (
                  <motion.div
                    initial={{ width: 0 }}
                    whileInView={{ width: `${channelBreakdown.otaPct}%` }}
                    viewport={{ once: true }}
                    transition={{ type: 'spring', stiffness: 120, damping: 22, delay: 0.08 }}
                    className="bg-amber-500"
                    title={`OTA: ${channelBreakdown.otaPct}%`}
                  />
                )}
                {channelBreakdown.editorialPressPct > 0 && (
                  <motion.div
                    initial={{ width: 0 }}
                    whileInView={{ width: `${channelBreakdown.editorialPressPct}%` }}
                    viewport={{ once: true }}
                    transition={{ type: 'spring', stiffness: 120, damping: 22, delay: 0.16 }}
                    className="bg-[#4E2D82]"
                    title={`Editorial & Press: ${channelBreakdown.editorialPressPct}%`}
                  />
                )}
                {channelBreakdown.localMapsPct > 0 && (
                  <motion.div
                    initial={{ width: 0 }}
                    whileInView={{ width: `${channelBreakdown.localMapsPct}%` }}
                    viewport={{ once: true }}
                    transition={{ type: 'spring', stiffness: 120, damping: 22, delay: 0.24 }}
                    className="bg-sky-500"
                    title={`Local & Maps: ${channelBreakdown.localMapsPct}%`}
                  />
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-xl bg-white px-3 py-2 shadow-sm">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Brand Direct
                  </span>
                  <p className="mt-0.5 font-display text-sm font-bold text-slate-900">
                    {channelBreakdown.brandDirectPct.toFixed(1)}%{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({channelBreakdown.brandDirectCitations})
                    </span>
                  </p>
                </div>
                <div className="rounded-xl bg-white px-3 py-2 shadow-sm">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    OTA
                  </span>
                  <p className="mt-0.5 font-display text-sm font-bold text-slate-900">
                    {channelBreakdown.otaPct.toFixed(1)}%{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({channelBreakdown.otaCitations})
                    </span>
                  </p>
                </div>
                <div className="rounded-xl bg-white px-3 py-2 shadow-sm">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-[#4E2D82]" />
                    Editorial &amp; Press
                  </span>
                  <p className="mt-0.5 font-display text-sm font-bold text-slate-900">
                    {channelBreakdown.editorialPressPct.toFixed(1)}%{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({channelBreakdown.editorialPressCitations})
                    </span>
                  </p>
                </div>
                <div className="rounded-xl bg-white px-3 py-2 shadow-sm">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-sky-500" />
                    Local &amp; Maps
                  </span>
                  <p className="mt-0.5 font-display text-sm font-bold text-slate-900">
                    {channelBreakdown.localMapsPct.toFixed(1)}%{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({channelBreakdown.localMapsCitations})
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {!payload.aiVisibility.slide4Image?.dataUrl && (
              <SentimentGauge score={payload.aiVisibility.brandSentimentScore} />
            )}
          </div>

          <div className="rounded-2xl border-2 border-[#5E2B97] bg-white p-5 text-[11px] leading-relaxed text-slate-800 lg:col-span-4">
            <h3 className="font-display text-xs font-bold text-slate-900 underline">
              How to Read This Report:
            </h3>
            <p className="mt-2.5">
              <strong className="text-slate-900">VISIBILITY SCORE:</strong> Every week we monitor
              each AI using 20 queries representing typical questions guests ask.{' '}
              <span className="font-bold italic text-[#FF0000]">
                There is no established KPI target for AI visibility. For the time being, we are
                using the historical SEO ranking success rate of &gt;30% as our target. But the
                higher the number, the better.
              </span>
            </p>
            <p className="mt-2.5">
              <strong className="text-slate-900">BRAND SENTIMENT:</strong> We monitor
              positive/neutral/negative connotations of AI responses. Closer to 50 indicates mostly
              factual references; farther above 50 indicates mostly positive references.
            </p>
            <p className="mt-2.5">
              <strong className="text-slate-900">BRAND MENTIONS:</strong> Simply adds up total times
              your property was mentioned across the 4 platforms we monitor. The higher the better.
            </p>
            <p className="mt-2.5">
              <strong className="text-slate-900">PAGES CITED:</strong> Total number of URLs the AIs
              are using to base their answers. See Top 10 Cited Domains on the next slide.
            </p>
          </div>
        </div>
      </section>

      {/* Slide 5: Share of Voice & Top 10 Cited Domains */}
      <section className="print-break relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 pb-8 shadow-card md:p-8 md:pb-10">
        <SlideHeader title="AI Visibility Progress" slideNumber={5} />

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {payload.aiVisibility.slide5Image?.dataUrl ? (
              <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={payload.aiVisibility.slide5Image.dataUrl}
                  alt="Share of Voice & Top 10 Cited Domains"
                  className="mx-auto max-h-[460px] w-full rounded-xl object-contain"
                />
              </div>
            ) : null}

            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-2 font-display text-sm font-bold text-slate-900">
                  CompSet Share of Voice &amp; Sentiment
                </h3>
                <ShareOfVoiceDonut entries={payload.aiVisibility.shareOfVoice} />
                <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-[#CCCCCC] text-slate-900">
                      <tr>
                        <th className="px-3 py-2 text-left font-display font-bold uppercase">
                          Property
                        </th>
                        <th className="px-3 py-2 text-right font-display font-bold uppercase">
                          SOV
                        </th>
                        <th className="px-3 py-2 text-right font-display font-bold uppercase">
                          Sentiment
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {compSetRows.map((c) => (
                        <tr
                          key={c.hotelName}
                          className={c.isClient ? 'bg-purple-50 font-bold' : ''}
                          style={c.isClient ? { color: brandPrimary } : undefined}
                        >
                          <td className="px-3 py-2">
                            {c.hotelName}
                            {c.isClient && (
                              <span className="ml-1.5 rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                                Client
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">{c.sovPct.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right">
                            {c.sentimentScore !== null ? (
                              <span
                                className={
                                  c.sentimentScore >= 55
                                    ? 'font-semibold text-emerald-700'
                                    : c.sentimentScore >= 45
                                      ? 'font-semibold text-slate-700'
                                      : 'font-semibold text-rose-700'
                                }
                              >
                                {Math.round(c.sentimentScore)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-2 font-display text-sm font-bold text-slate-900">
                  Top 10 Cited Domains
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-[#CCCCCC] text-slate-900">
                      <tr>
                        <th className="px-3 py-2 text-left font-display font-bold uppercase">
                          Domain
                        </th>
                        <th className="px-3 py-2 text-left font-display font-bold uppercase">
                          Channel
                        </th>
                        <th className="px-3 py-2 text-right font-display font-bold uppercase">
                          Citations
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payload.aiVisibility.top10CitedDomains.slice(0, 10).map((d) => {
                        const ch =
                          d.channel ??
                          classifyHospitalityUrl(d.domain, {
                            propertyName: payload.propertyName,
                          });
                        const badgeCls =
                          ch === 'Brand Direct'
                            ? 'bg-emerald-50 text-emerald-700'
                            : ch === 'OTA'
                              ? 'bg-amber-50 text-amber-700'
                              : ch === 'Local & Maps'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-purple-50 text-[#4E2D82]';
                        return (
                          <tr key={d.domain}>
                            <td className="px-3 py-2 font-medium text-slate-800">{d.domain}</td>
                            <td className="px-3 py-2">
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                                {ch}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">
                              {d.citations}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#5E2B97] bg-white p-5 text-xs leading-relaxed text-slate-800 lg:col-span-4">
            <h3 className="font-display text-sm font-bold text-slate-900 underline">
              How to Read This Report:
            </h3>
            <p className="mt-3">
              <strong className="text-slate-900">Share of Voice:</strong> To put your visibility
              score in perspective to your competitors, we take all of the mentions we find for you
              and your competitors to get &ldquo;100&rdquo;. Your mentions and theirs are displayed
              as a % of this whole. Higher is better.
            </p>
            <p className="mt-3">
              <strong className="text-slate-900">Top 10 Cited Domains:</strong> Of all of the
              answers AI is giving about you or your comp set, these are the domains it is citing as
              the source data. Useful to see what sites should gain more attention for content or
              reviews.
            </p>
          </div>
        </div>
      </section>

      {/* Slide 6: Topic-Level AI Visibility */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 pb-8 shadow-card md:p-8 md:pb-10">
        <SlideHeader title="AI Visibility Progress" slideNumber={6} />

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {payload.aiVisibility.slide6Image?.dataUrl ? (
              <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={payload.aiVisibility.slide6Image.dataUrl}
                  alt="Topic Visibility Performance"
                  className="mx-auto max-h-[460px] w-full rounded-xl object-contain"
                />
              </div>
            ) : null}

            <TopicVisibilityBarChart topics={payload.aiVisibility.topicScores} />
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-[#CCCCCC] text-slate-900">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-display text-xs font-bold">Topic</th>
                    <th className="px-4 py-2.5 text-right font-display text-xs font-bold">
                      Visibility Score
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payload.aiVisibility.topicScores.map((t) => (
                    <tr key={t.topic}>
                      <td className="px-4 py-2 font-medium text-slate-800">{t.topic}</td>
                      <td
                        className={`px-4 py-2 text-right font-bold ${
                          t.visibilityPct >= 30 ? 'text-emerald-700' : 'text-[#4E2D82]'
                        }`}
                      >
                        {t.visibilityPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#5E2B97] bg-white p-5 text-xs leading-relaxed text-slate-800 lg:col-span-4">
            <h3 className="font-display text-sm font-bold text-slate-900 underline">
              How to Read This Report:
            </h3>
            <p className="mt-3">
              <strong className="text-slate-900">Topic:</strong> We monitor various prompts as an
              average guest might ask while researching your market for hotels. This gives us a
              clear understanding of how visible your property is in the key areas we monitor.
            </p>
            <p className="mt-3">
              <strong className="text-slate-900">Visibility Score:</strong> Same as the overall
              score, showing estimated visibility for each topic.{' '}
              <span className="font-bold italic text-slate-900">
                There is no established KPI target for AI visibility. For the time being, we are
                using the historical SEO ranking success rate of &gt;30% as our target. But the
                higher the number, the better.
              </span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
