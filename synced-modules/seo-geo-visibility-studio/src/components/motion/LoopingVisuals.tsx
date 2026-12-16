'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

/**
 * GIF-like continuous 60fps AI Search Radar / Orbital GEO Scanner
 * Shows ChatGPT, Gemini, Perplexity & AI Overview orbiting a hotel node
 * with sweeping radar beam, firing citation packets, and live rotating telemetry.
 */
export function GeoRadarLiveVisual({ compact = false }: { compact?: boolean }) {
  const [activeIndex, setActiveIndex] = useState(0);

  const liveSignals = [
    { platform: 'ChatGPT', query: '"Best business hotels near downtown"', status: 'Cited #1 • Brand Direct', score: '44.2%' },
    { platform: 'Gemini', query: '"Family hotels with indoor pool"', status: 'Cited • +12 Sentiment', score: '46.8%' },
    { platform: 'Perplexity', query: '"Top-rated Marriott & Hilton stays"', status: '3 Source URLs Grounded', score: '48.1%' },
    { platform: 'AI Overview', query: '"Direct booking rates & suites"', status: 'Direct > OTA Share +9%', score: '49.5%' },
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % liveSignals.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [liveSignals.length]);

  const active = liveSignals[activeIndex]!;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-slate-950/90 ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      } shadow-2xl`}
    >
      {/* Ambient glowing orbs */}
      <div
        aria-hidden="true"
        className="animate-aurora pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#a3d11b]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-aurora-delayed pointer-events-none absolute -bottom-12 -left-10 h-44 w-44 rounded-full bg-purple-600/25 blur-3xl"
      />

      {/* Top live indicator bar */}
      <div className="relative z-10 flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-slate-400">
        <span className="inline-flex items-center gap-1.5 text-brand">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-brand" />
          </span>
          LIVE GEO TELEMETRY
        </span>
        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
          20-Query Probe
        </span>
      </div>

      {/* Animated SVG Radar + Orbiting AI Nodes */}
      <div className={`relative mx-auto ${compact ? 'my-2 h-40 w-40' : 'my-3 h-52 w-52'}`}>
        <svg viewBox="0 0 220 220" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id="radarSweepGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#a3d11b" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#a3d11b" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="beamLine" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a3d11b" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.4" />
            </linearGradient>
          </defs>

          {/* Concentric radar rings */}
          <circle cx="110" cy="110" r="94" fill="none" stroke="rgba(148,163,184,0.16)" strokeDasharray="3 5" />
          <circle cx="110" cy="110" r="64" fill="none" stroke="rgba(148,163,184,0.22)" />
          <circle cx="110" cy="110" r="34" fill="none" stroke="rgba(163,209,27,0.3)" />

          {/* Sweeping radar sector */}
          <g className="animate-radar" style={{ transformOrigin: '110px 110px' }}>
            <path d="M110,110 L110,16 A94,94 0 0,1 196,74 Z" fill="url(#radarSweepGrad)" />
            <line x1="110" y1="110" x2="110" y2="16" stroke="#a3d11b" strokeWidth="1.5" strokeOpacity="0.85" />
          </g>

          {/* Animated citation flow lines from 4 AI platforms */}
          {[
            { x: 32, y: 48, label: 'GPT', color: '#10b981' },
            { x: 188, y: 52, label: 'GEM', color: '#38bdf8' },
            { x: 186, y: 170, label: 'PPLX', color: '#c084fc' },
            { x: 34, y: 168, label: 'AIO', color: '#f59e0b' },
          ].map((node, i) => (
            <g key={node.label}>
              <line
                x1={node.x}
                y1={node.y}
                x2={110}
                y2={110}
                stroke={i === activeIndex ? '#a3d11b' : 'rgba(148,163,184,0.28)'}
                strokeWidth={i === activeIndex ? 2 : 1}
                className="animate-dash-flow"
              />
              <motion.circle
                cx={node.x}
                cy={node.y}
                r={i === activeIndex ? 15 : 12}
                fill="#0f172a"
                stroke={node.color}
                strokeWidth={i === activeIndex ? 2.2 : 1.3}
                animate={{
                  scale: i === activeIndex ? [1, 1.12, 1] : 1,
                }}
                transition={{ duration: 1.4, repeat: Infinity }}
              />
              <text
                x={node.x}
                y={node.y + 3}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="8"
                fontWeight="700"
              >
                {node.label}
              </text>
            </g>
          ))}

          {/* Center pulsing hotel hub */}
          <circle
            cx="110"
            cy="110"
            r="22"
            fill="rgba(163,209,27,0.22)"
            className="animate-pulse-ring"
            style={{ transformOrigin: '110px 110px' }}
          />
          <circle cx="110" cy="110" r="20" fill="#a3d11b" />
          <text x="110" y="108" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="900">
            HOTEL
          </text>
          <text x="110" y="118" textAnchor="middle" fill="#0f172a" fontSize="7" fontWeight="700">
            BRAND
          </text>
        </svg>
      </div>

      {/* Live rotating query ticker (GIF-style looping readout) */}
      <div className="relative z-10 min-h-[62px] rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
        <AnimatePresence mode="wait">
          <motion.div
            key={active.platform}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35 }}
            className="flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-brand">
                <span>{active.platform}</span>
                <span className="text-slate-500">•</span>
                <span className="text-emerald-300">{active.status}</span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-300">{active.query}</p>
            </div>
            <div className="shrink-0 rounded-lg bg-brand/15 px-2.5 py-1 font-display text-xs font-extrabold text-brand">
              {active.score}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * GIF-like continuous animated Brand-Safety Redirect-Chain Scanner
 * Visualizes 301/302/meta-refresh inspection & 3-state classification.
 */
export function CrawlerShieldLoopVisual() {
  const [tick, setTick] = useState(0);

  const items = [
    { domain: 'cntraveler.com', status: '403 → Bot-Blocked Review', color: 'text-amber-300 bg-amber-500/15 border-amber-400/30' },
    { domain: 'visitdetroit.com', status: '200 OK → Verified Safe', color: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30' },
    { domain: 'old-hotel-blog.net', status: '302 → sedoparking (Dropped)', color: 'text-rose-300 bg-rose-500/15 border-rose-400/30' },
  ];

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % items.length), 2200);
    return () => clearInterval(id);
  }, [items.length]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-4 text-white">
      <div className="mb-2.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <span className="text-sky-300">Smart Redirect-Chain Shield</span>
        <span className="text-slate-500">8s Timeout • AS &gt; 6</span>
      </div>

      {/* Moving laser scan line */}
      <div
        aria-hidden="true"
        className="animate-laser-scan pointer-events-none absolute left-0 right-0 top-10 h-0.5 bg-gradient-to-r from-transparent via-brand to-transparent shadow-[0_0_12px_#a3d11b]"
      />

      <div className="space-y-2">
        {items.map((item, idx) => {
          const isScanning = idx === tick;
          return (
            <motion.div
              key={item.domain}
              animate={{
                scale: isScanning ? 1.02 : 1,
                borderColor: isScanning ? 'rgba(163, 209, 27, 0.55)' : 'rgba(51, 65, 85, 0.6)',
              }}
              transition={{ duration: 0.3 }}
              className="flex items-center justify-between gap-2 rounded-xl border bg-slate-800/70 px-3 py-2 text-[11px]"
            >
              <span className="truncate font-mono text-slate-200">{item.domain}</span>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${item.color}`}>
                {item.status}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * GIF-like continuous animated 4-Step Pipeline Data Stream
 * Shows glowing data packets flowing smoothly from Step 1 -> 2 -> 3 -> 4.
 */
export function PipelineFlowStripVisual() {
  const nodes = [
    { step: '01', label: 'Positions', accent: '#10b981' },
    { step: '02', label: 'Smart Crawl', accent: '#38bdf8' },
    { step: '03', label: 'GEO Probe', accent: '#a855f7' },
    { step: '04', label: '6-Slide Deck', accent: '#a3d11b' },
  ];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3.5 shadow-sm">
      <div className="relative flex items-center justify-between gap-2">
        {/* Connecting animated SVG line */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-1/2 hidden h-4 w-[calc(100%-4rem)] -translate-y-1/2 sm:block"
          preserveAspectRatio="none"
          viewBox="0 0 600 16"
        >
          <line
            x1="0"
            y1="8"
            x2="600"
            y2="8"
            stroke="#cbd5e1"
            strokeWidth="2"
            strokeDasharray="4 6"
          />
          <line
            x1="0"
            y1="8"
            x2="600"
            y2="8"
            stroke="#a3d11b"
            strokeWidth="2.5"
            className="animate-dash-flow"
          />
        </svg>

        {nodes.map((node, i) => (
          <motion.div
            key={node.step}
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.08 }}
            className="relative z-10 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-sm"
          >
            <motion.span
              animate={{ scale: [1, 1.15, 1] }}
              transition={{ duration: 2.2, delay: i * 0.45, repeat: Infinity }}
              className="flex h-6 w-6 items-center justify-center rounded-lg font-display text-[10px] font-black text-white"
              style={{ backgroundColor: node.accent }}
            >
              {node.step}
            </motion.span>
            <span className="hidden text-xs font-bold text-slate-800 sm:inline">{node.label}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/**
 * GIF-like animated Direct vs. OTA Citation Split visual
 */
export function DirectVsOtaLoopVisual() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setPhase((p) => (p + 1) % 3), 2600);
    return () => clearInterval(id);
  }, []);

  const bars = [
    { label: 'Brand Direct', values: [34, 41, 46], color: 'bg-emerald-500' },
    { label: 'OTA (Booking / Expedia)', values: [42, 36, 31], color: 'bg-amber-500' },
    { label: 'Editorial & Press', values: [16, 15, 15], color: 'bg-purple-500' },
    { label: 'Local & Maps', values: [8, 8, 8], color: 'bg-sky-500' },
  ];

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <span className="text-[#4E2D82]">Direct vs. OTA AI Citation Split</span>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
          Month {phase + 1} Trend
        </span>
      </div>
      <div className="space-y-2.5">
        {bars.map((b) => {
          const pct = b.values[phase]!;
          return (
            <div key={b.label}>
              <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                <span>{b.label}</span>
                <span className="font-mono text-slate-900">{pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  className={`h-full rounded-full ${b.color}`}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
