'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const SOV_COLORS = ['#a3d11b', '#0f172a', '#3b82f6', '#10b981', '#94a3b8', '#cbd5e1'];

export function KeywordRankDistributionBar({
  buckets,
  title = 'Organic Keyword Ranking Distribution (Pos 1–40)',
}: {
  buckets: { top3: number; pos4_10: number; pos11_20: number; pos21_40: number };
  title?: string;
}) {
  const total = Math.max(
    1,
    buckets.top3 + buckets.pos4_10 + buckets.pos11_20 + buckets.pos21_40
  );

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-xs font-bold text-slate-800">{title}</span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Pos 1–3 ({buckets.top3})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-brand" />
            Pos 4–10 ({buckets.pos4_10})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
            Pos 11–20 ({buckets.pos11_20})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
            Pos 21–40 ({buckets.pos21_40})
          </span>
        </div>
      </div>
      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
        {buckets.top3 > 0 && (
          <div
            style={{ width: `${(buckets.top3 / total) * 100}%` }}
            className="h-full bg-emerald-500 transition-all"
            title={`Pos 1–3: ${buckets.top3}`}
          />
        )}
        {buckets.pos4_10 > 0 && (
          <div
            style={{ width: `${(buckets.pos4_10 / total) * 100}%` }}
            className="h-full bg-brand transition-all"
            title={`Pos 4–10: ${buckets.pos4_10}`}
          />
        )}
        {buckets.pos11_20 > 0 && (
          <div
            style={{ width: `${(buckets.pos11_20 / total) * 100}%` }}
            className="h-full bg-amber-400 transition-all"
            title={`Pos 11–20: ${buckets.pos11_20}`}
          />
        )}
        {buckets.pos21_40 > 0 && (
          <div
            style={{ width: `${(buckets.pos21_40 / total) * 100}%` }}
            className="h-full bg-sky-400 transition-all"
            title={`Pos 21–40: ${buckets.pos21_40}`}
          />
        )}
      </div>
    </div>
  );
}

export function BacklinkGrowthChart({
  startBacklinks,
  endBacklinks,
  startRefDomains,
  endRefDomains,
}: {
  startBacklinks: number | null;
  endBacklinks: number | null;
  startRefDomains: number | null;
  endRefDomains: number;
}) {
  const data = [
    {
      metric: 'Backlinks',
      Start: startBacklinks ?? 0,
      End: endBacklinks ?? 0,
    },
    {
      metric: 'Referring Domains',
      Start: startRefDomains ?? 0,
      End: endRefDomains,
    },
  ];

  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          <XAxis dataKey="metric" tick={{ fontSize: 12, fill: '#475569' }} />
          <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
          <Tooltip
            contentStyle={{
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              fontSize: '12px',
            }}
          />
          <Bar dataKey="Start" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
          <Bar dataKey="End" fill="#a3d11b" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SentimentGauge({ score }: { score: number | null }) {
  const safeScore = score ?? 50;
  const pct = Math.max(0, Math.min(100, safeScore));
  const statusLabel =
    score === null
      ? 'Not Measured'
      : score > 55
        ? 'Positive Brand Sentiment'
        : score >= 45
          ? 'Factual Neutral Baseline'
          : 'Needs Sentiment Recovery';

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>0 (Negative)</span>
        <span className="font-semibold text-slate-900">50 = Factual Neutral</span>
        <span>100 (Positive)</span>
      </div>
      <div className="relative mt-3 h-4 w-full overflow-hidden rounded-full bg-gradient-to-r from-rose-200 via-amber-100 to-brand/70">
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-slate-800"
          style={{ left: '50%' }}
          title="50 Neutral Baseline"
        />
        <div
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="font-display text-lg font-extrabold text-slate-900">
          {score !== null ? `${score} / 100` : '—'}
        </span>
        <span className="rounded-full border border-brand/30 bg-brand-50 px-3 py-0.5 text-xs font-semibold text-slate-800">
          {statusLabel}
        </span>
      </div>
    </div>
  );
}

export function ShareOfVoiceDonut({
  entries,
}: {
  entries: Array<{ hotelName: string; sovPct: number; isClient: boolean }>;
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={entries}
            dataKey="sovPct"
            nameKey="hotelName"
            innerRadius={56}
            outerRadius={88}
            paddingAngle={2}
          >
            {entries.map((entry, idx) => (
              <Cell
                key={entry.hotelName}
                fill={entry.isClient ? '#a3d11b' : SOV_COLORS[(idx % (SOV_COLORS.length - 1)) + 1]}
              />
            ))}
          </Pie>
          <Tooltip
            formatter={(v: number) => `${v.toFixed(1)}%`}
            contentStyle={{
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              fontSize: '12px',
            }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopicVisibilityBarChart({
  topics,
}: {
  topics: Array<{ topic: string; visibilityPct: number }>;
}) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={topics}
          layout="vertical"
          margin={{ top: 10, right: 24, left: 20, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#475569' }} />
          <YAxis
            type="category"
            dataKey="topic"
            width={185}
            tick={{ fontSize: 11, fill: '#0f172a' }}
          />
          <Tooltip
            formatter={(v: number) => `${v}%`}
            contentStyle={{
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              fontSize: '12px',
            }}
          />
          <ReferenceLine x={30} stroke="#0f172a" strokeDasharray="4 4" label="30% Target" />
          <Bar dataKey="visibilityPct" radius={[0, 6, 6, 0]}>
            {topics.map((t) => (
              <Cell key={t.topic} fill={t.visibilityPct >= 30 ? '#a3d11b' : '#cbd5e1'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DeltaBadge({
  delta,
  suffix = '',
  label,
}: {
  delta: number | null | undefined;
  suffix?: string;
  label?: string;
}) {
  if (delta === null || delta === undefined) {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
        {label ? `${label} —` : 'No prior period'}
      </span>
    );
  }
  const isUp = delta > 0;
  const isDown = delta < 0;
  const formatted = `${isUp ? '+' : ''}${delta}${suffix}`;
  const colorClass = isUp
    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
    : isDown
      ? 'bg-rose-50 text-rose-700 border border-rose-200'
      : 'bg-slate-100 text-slate-600 border border-slate-200';

  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${colorClass}`}>
      {formatted}
      {label ? ` ${label}` : ' MoM'}
    </span>
  );
}

export function TrendSparkline({
  values,
  color = '#4E2D82',
  baseline,
}: {
  values: Array<number | null>;
  color?: string;
  baseline?: number;
}) {
  const clean = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (clean.length < 2) {
    return (
      <div className="flex h-8 items-center text-[10px] italic text-slate-400">
        Need ≥2 snapshots for trendline
      </div>
    );
  }

  const width = 128;
  const height = 32;
  const pad = 4;
  const allVals = baseline !== undefined ? [...clean, baseline] : clean;
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const span = max - min || 1;

  const coords = clean.map((v, i) => {
    const x = pad + (i / (clean.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return { x, y };
  });

  const pathD = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const baselineY =
    baseline !== undefined
      ? height - pad - ((baseline - min) / span) * (height - pad * 2)
      : null;

  const last = coords[coords.length - 1]!;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-8 w-32 overflow-visible"
      role="img"
      aria-label="Month-over-month trend sparkline"
    >
      {baselineY !== null && (
        <line
          x1={pad}
          y1={baselineY}
          x2={width - pad}
          y2={baselineY}
          stroke="#94a3b8"
          strokeDasharray="3 3"
          strokeWidth={1}
        />
      )}
      <path d={pathD} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r={2.8} fill={color} />
    </svg>
  );
}
