'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  Globe,
  Layers,
  Presentation,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  AnimatedNumber,
  FadeInUp,
  SpotlightCard,
  StaggerContainer,
  StaggerItem,
} from '@/components/motion/MotionPrimitives';
import {
  CrawlerShieldLoopVisual,
  DirectVsOtaLoopVisual,
  GeoRadarLiveVisual,
  PipelineFlowStripVisual,
} from '@/components/motion/LoopingVisuals';

export function AnimatedHomeClient() {
  return (
    <div className="grid-dot-bg min-h-screen bg-[#f8fafc]">
      {/* Sticky Glassmorphic Header */}
      <header className="glass-nav sticky top-0 z-30 border-b border-slate-200/80">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-6">
          <Link href="/" className="group flex items-center gap-3">
            <motion.div
              whileHover={{ rotate: -6, scale: 1.08 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-brand font-display text-[15px] font-black text-slate-900 shadow-glow"
            >
              SGV
            </motion.div>
            <div className="flex flex-col justify-center">
              <span className="mt-0.5 block font-display text-[19px] font-black uppercase leading-none tracking-tight text-slate-900">
                SEO &amp; GEO
              </span>
              <span className="mt-1.5 block font-display text-[11px] font-light uppercase leading-none tracking-[0.22em] text-slate-700">
                VISIBILITY STUDIO v2.0
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              href="/report/demo"
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-display text-xs font-bold text-slate-700 transition hover:border-purple-300 hover:bg-purple-50 hover:text-[#4E2D82] sm:inline-flex"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Live Demo Report
            </Link>
            <Link
              href="/studio"
              className="shimmer-cta inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-display text-xs font-bold text-brand shadow-md transition hover:bg-slate-800"
            >
              Open Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-6 py-10">
        {/* Hero Card with Liquid Aurora Mesh & Live GEO Radar */}
        <FadeInUp y={24}>
          <section className="grid-dot-dark relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 p-7 text-white shadow-2xl md:p-11">
            {/* Ambient Aurora Orbs */}
            <div
              aria-hidden="true"
              className="animate-aurora pointer-events-none absolute -left-20 -top-24 h-72 w-72 rounded-full bg-[#4E2D82]/45 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="animate-aurora-delayed pointer-events-none absolute -bottom-24 right-12 h-72 w-72 rounded-full bg-[#a3d11b]/20 blur-3xl"
            />

            <div className="relative z-10 grid items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <motion.span
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.4 }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/10 px-3.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider text-brand"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  v2.0 GA • Live GEO Probe &amp; CompSet Engine
                </motion.span>

                <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.12] tracking-tight md:text-5xl">
                  Turn raw Semrush &amp; AI signals into{' '}
                  <span className="animate-gradient-text bg-gradient-to-r from-[#a3d11b] via-emerald-300 to-purple-300 bg-clip-text text-transparent">
                    executive 6-slide reports.
                  </span>
                </h1>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 md:text-base">
                  Dynamic reporting windows, redirect-aware brand-safety crawling, Direct vs. OTA
                  AI citation tracking, MoM historical sparklines, and zero-CSV Live 20-Query GEO
                  probing—in one fluid hospitality studio.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href="/studio"
                    className="shimmer-cta inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3.5 font-display text-sm font-bold text-slate-900 shadow-glow transition hover:-translate-y-0.5 hover:bg-brand-light"
                  >
                    Launch 4-Step Operator Studio
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/report/demo"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 font-display text-sm font-semibold text-white backdrop-blur transition hover:border-brand/50 hover:bg-white/10"
                  >
                    Explore Interactive Report
                  </Link>
                </div>

                {/* Animated Hero Telemetry Counters */}
                <div className="mt-8 grid grid-cols-3 gap-3 border-t border-white/10 pt-6">
                  <div>
                    <p className="font-display text-2xl font-extrabold text-brand">
                      <AnimatedNumber value={20} suffix="+" />
                    </p>
                    <p className="text-[11px] text-slate-400">Live GEO Guest Prompts</p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-extrabold text-white">
                      <AnimatedNumber value={100} suffix="%" />
                    </p>
                    <p className="text-[11px] text-slate-400">Normalized CompSet SOV</p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-extrabold text-emerald-300">
                      <AnimatedNumber value={6} suffix=" Slides" />
                    </p>
                    <p className="text-[11px] text-slate-400">White-Label PPTX &amp; Web</p>
                  </div>
                </div>
              </div>

              <div className="animate-float lg:col-span-5">
                <GeoRadarLiveVisual />
              </div>
            </div>
          </section>
        </FadeInUp>

        {/* Animated Data Packet Pipeline Strip */}
        <FadeInUp delay={0.08}>
          <PipelineFlowStripVisual />
        </FadeInUp>

        {/* Interactive Spotlight 4-Step Pipeline Grid */}
        <StaggerContainer className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <StaggerItem>
            <SpotlightCard className="h-full rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-emerald-600 transition-transform duration-300 group-hover:scale-110">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <p className="mt-3 font-display text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Step 01
              </p>
              <h2 className="mt-0.5 font-display text-sm font-bold text-slate-900">
                Organic Positions
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Extracts Top 8–11 gained keywords and outputs styled{' '}
                <code>Organic Positions.xlsx</code> for Slide 2.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem>
            <SpotlightCard
              spotlightColor="rgba(56, 189, 248, 0.16)"
              className="h-full rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600 transition-transform duration-300 group-hover:scale-110">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <p className="mt-3 font-display text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Step 02
              </p>
              <h2 className="mt-0.5 font-display text-sm font-bold text-slate-900">
                Smart Ref Domains Crawler
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Enforces <code>ascore &gt; 6</code>, dynamic reporting windows, redirect-chain
                parking detection, and <code>403</code> bot-review routing.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem>
            <SpotlightCard
              spotlightColor="rgba(168, 85, 247, 0.16)"
              className="h-full rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-purple-100 bg-purple-50 text-purple-600 transition-transform duration-300 group-hover:scale-110">
                <BarChart3 className="h-5 w-5" />
              </div>
              <p className="mt-3 font-display text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Step 03
              </p>
              <h2 className="mt-0.5 font-display text-sm font-bold text-slate-900">
                AI Visibility &amp; Live Probe
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Upload PDFs/CSV or run the Zero-CSV Live 20-Query Probe across OpenAI, Gemini &amp;
                Perplexity with Direct vs. OTA split.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem>
            <SpotlightCard
              spotlightColor="rgba(163, 209, 27, 0.25)"
              className="h-full rounded-2xl border border-brand/50 bg-brand-50 p-5 shadow-card"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-slate-900 transition-transform duration-300 group-hover:scale-110">
                <Presentation className="h-5 w-5" />
              </div>
              <p className="mt-3 font-display text-[11px] font-bold uppercase tracking-wider text-brand-dark">
                Step 04
              </p>
              <h2 className="mt-0.5 font-display text-sm font-bold text-slate-900">
                White-Label 6-Slide Deck
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Generates custom-branded <code>.pptx</code> decks with CompSet tables, MoM trend
                snapshots, and print-ready client web reports.
              </p>
            </SpotlightCard>
          </StaggerItem>
        </StaggerContainer>

        {/* Live Looping Feature Visuals Showcase */}
        <FadeInUp delay={0.1}>
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Globe className="h-4 w-4 text-sky-600" />
                Bot-Resilient Redirect-Chain Brand Safety
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Inspects every <code>301</code>, <code>302</code>, and <code>meta refresh</code>{' '}
                hop so parked or affiliate domains are caught while high-authority press outlets
                returning <code>403/429</code> are preserved in a dedicated Excel review tab.
              </p>
              <CrawlerShieldLoopVisual />
            </div>

            <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Layers className="h-4 w-4 text-[#4E2D82]" />
                Direct vs. OTA AI Citation Intelligence
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Automatically classifies every AI-cited source into Brand Direct, OTA, Editorial
                &amp; Press, and Local &amp; Maps—paired with SQLite/Turso MoM trendlines.
              </p>
              <DirectVsOtaLoopVisual />
            </div>
          </section>
        </FadeInUp>
      </main>
    </div>
  );
}
