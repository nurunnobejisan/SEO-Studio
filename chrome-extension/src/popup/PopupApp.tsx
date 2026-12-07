import React, { useState, useEffect } from "react";
import {
  ExternalLink,
  ArrowRight,
  Info,
  RotateCw,
  Globe,
  Layers,
  Sparkles,
  Eye,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Cpu,
  Code,
  Image as ImageIcon,
  Heading,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  ComplexRingGauge,
  EXT_SPRING,
  ExtCountUp,
  ExtLottieScene,
  ExtMotionProvider,
  ExtReveal,
  ExtSpotlight,
  ExtStagger,
  ExtStaggerItem,
  FloatingParticleField,
  QuantumConstellationBanner,
  ScanBeamPass,
  TelemetryWave,
} from "../components/MotionPrimitives";
import { PageAuditData } from "../types/extension";
import { calculateSeoScores, DEFAULT_COMPOSITE_WEIGHTS } from "../data/seoStudioTemplates";
import { checkPageRestriction } from "../utils/urlSecurity";
import { getActiveScoringWeights } from "../utils/activePack";
import type { ScoringWeights } from "../../../src/schemas/validation";
import {
  calculatePixelWidth,
  TITLE_PIXEL_LIMIT,
  META_DESC_PIXEL_LIMIT,
} from "../utils/pixelCalculator";

export function PopupApp() {
  const [pageData, setPageData] = useState<PageAuditData | null>(null);
  const [tabId, setTabId] = useState<number | undefined>();
  const [isRestricted, setIsRestricted] = useState(false);
  const [restrictionReason, setRestrictionReason] = useState<string | undefined>();
  const [needsReload, setNeedsReload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeOverlays, setActiveOverlays] = useState<{
    headings: boolean;
    missingAlts: boolean;
    schemas: boolean;
  }>({
    headings: false,
    missingAlts: false,
    schemas: false,
  });

  // Composite weights of the active vertical pack (Tasks 2.4 / 3.2).
  const [packWeights, setPackWeights] = useState<ScoringWeights>(DEFAULT_COMPOSITE_WEIGHTS);
  useEffect(() => {
    let cancelled = false;
    getActiveScoringWeights()
      .then((w) => {
        if (!cancelled) setPackWeights(w);
      })
      .catch(() => {
        // Storage unavailable → keep the default pack weights.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const auditTab = (targetTabId: number) => {
    setLoading(true);
    setNeedsReload(false);

    chrome.tabs.sendMessage(targetTabId, { type: "EXTRACT_PAGE_DATA" }, async (res) => {
      if (!chrome.runtime.lastError && res && res.data) {
        setPageData(res.data);
        setNeedsReload(false);
        setLoading(false);
        return;
      }

      // If content script was not already running (e.g. tab opened before extension load/update),
      // dynamically inject content.js on the fly via chrome.scripting
      if (chrome.scripting && chrome.scripting.executeScript) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: targetTabId },
            files: ["content.js"],
          });

          // Wait 120ms for listener initialization and retry extraction
          setTimeout(() => {
            chrome.tabs.sendMessage(targetTabId, { type: "EXTRACT_PAGE_DATA" }, (retryRes) => {
              if (!chrome.runtime.lastError && retryRes && retryRes.data) {
                setPageData(retryRes.data);
                setNeedsReload(false);
              } else {
                setNeedsReload(true);
              }
              setLoading(false);
            });
          }, 120);
          return;
        } catch {
          setNeedsReload(true);
          setLoading(false);
          return;
        }
      }

      setNeedsReload(true);
      setLoading(false);
    });
  };

  useEffect(() => {
    if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.query) {
      chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
        if (!tab || !tab.id) {
          setLoading(false);
          return;
        }
        setTabId(tab.id);

        const check = checkPageRestriction(tab.url);
        if (check.isRestricted) {
          setIsRestricted(true);
          setRestrictionReason(check.reason);
          setLoading(false);
          return;
        }

        setIsRestricted(false);
        auditTab(tab.id);
      });
    } else {
      setLoading(false);
    }
  }, []);

  const openSidePanel = () => {
    if (typeof chrome !== "undefined" && tabId) {
      if (chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel.open({ tabId }).catch(() => {
          chrome.runtime.sendMessage({ type: "OPEN_SIDEPANEL", tabId });
        });
      } else {
        chrome.runtime.sendMessage({ type: "OPEN_SIDEPANEL", tabId }, () => {
          if (chrome.runtime.lastError) {}
        });
      }
      setTimeout(() => window.close(), 100);
    }
  };

  const handleReload = () => {
    if (tabId && typeof chrome !== "undefined" && chrome.tabs?.reload) {
      setLoading(true);
      setNeedsReload(false);
      chrome.tabs.reload(tabId, {}, () => {
        setTimeout(() => {
          if (tabId) auditTab(tabId);
        }, 1200);
      });
    }
  };

  const toggleOverlay = (type: "headings" | "missingAlts" | "schemas") => {
    if (!tabId) return;
    const newState = !activeOverlays[type];
    setActiveOverlays((prev) => ({ ...prev, [type]: newState }));
    chrome.tabs.sendMessage(tabId, {
      type: "TOGGLE_OVERLAY",
      overlayType: type,
      enabled: newState,
    }, () => {
      if (chrome.runtime.lastError) {
        // Silently handled
      }
    });
  };

  const scores = pageData
    ? calculateSeoScores(pageData, packWeights)
    : {
        overall: isRestricted ? 100 : 0,
        onPage: isRestricted ? 100 : 0,
        schemaTechnical: isRestricted ? 100 : 0,
        geoAiReadiness: isRestricted ? 100 : 0,
        grade: isRestricted ? "A" : "—",
        gradeColor: isRestricted ? "#10b981" : "#64748b",
        quickWins: [],
      };

  // Google SERP Pixel Metrics
  const titlePx = pageData?.titlePixelWidth || (pageData?.title ? calculatePixelWidth(pageData.title) : 0);
  const metaDescPx = pageData?.metaDescPixelWidth || (pageData?.metaDesc ? calculatePixelWidth(pageData.metaDesc) : 0);
  const titlePercent = Math.min(100, Math.round((titlePx / TITLE_PIXEL_LIMIT) * 100));
  const metaDescPercent = Math.min(100, Math.round((metaDescPx / META_DESC_PIXEL_LIMIT) * 100));

  const prefersReduced = useReducedMotion();

  return (
    <ExtMotionProvider>
    <div className="ext-atmosphere dark relative w-[396px] max-h-[600px] overflow-y-auto p-4 text-slate-100 font-sans shadow-2xl selection:bg-emerald-500 selection:text-slate-950">
      <FloatingParticleField />
      <div className="relative z-10">
      {/* Glass Brand Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <ExtLottieScene variant="radar-scan" size={24} />
          <span className="font-display text-xs font-black tracking-wider text-white uppercase">
            SEO &amp; GEO STUDIO
          </span>
          <TelemetryWave active={!isRestricted} />
        </div>
        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => tabId && auditTab(tabId)}
            title="Re-scan live DOM"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/5 text-slate-300 hover:text-white hover:bg-white/10 transition"
          >
            <RotateCw className={`h-3 w-3 ${loading ? "animate-spin text-emerald-400" : ""}`} />
          </motion.button>
          <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 nums">
            v3.2.1
          </span>
        </div>
      </div>

      {/* Universal URL, CMS & Category Bar */}
      <ExtReveal className="ext-glass mt-2.5 rounded-xl p-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate text-xs font-semibold text-slate-100">
              {isRestricted ? "Browser System Page" : pageData?.hostname || "Auditing active page..."}
            </span>
          </div>
          <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 uppercase">
            {isRestricted ? "SYSTEM" : pageData?.protocol.replace(":", "").toUpperCase() || "LIVE"}
          </span>
        </div>

        {/* CMS & Category Intelligence Pills */}
        {!isRestricted && (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10px]">
            <div className="flex items-center gap-1.5 truncate">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-semibold text-emerald-300 truncate">
                {pageData?.siteCategoryLabel || (loading ? "Detecting Category..." : "Universal Site")}
              </span>
            </div>
            <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[9px] font-medium text-slate-300 border border-white/10">
              {pageData?.detectedCmsLabel || (loading ? "Analyzing CMS..." : "Web Application")}
            </span>
          </div>
        )}
      </ExtReveal>

      {/* Restricted System Page Banner */}
      {isRestricted && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-sky-800/40 bg-sky-950/40 p-2.5 text-[11px] text-sky-200">
          <Info className="h-4 w-4 shrink-0 text-sky-400 mt-0.5" />
          <span>
            {restrictionReason
              ? `RESTRICTED_PAGE: ${restrictionReason}. Open any https:// website to audit live DOM.`
              : "RESTRICTED_PAGE: Live page scan unavailable on internal browser pages. Open any live website to inspect DOM."}
          </span>
        </div>
      )}

      {/* Needs Reload Banner */}
      {needsReload && !isRestricted && (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-800/50 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
          <div className="flex items-center gap-1.5">
            <RotateCw className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>Connection reset. Click refresh to inspect.</span>
          </div>
          <button
            type="button"
            onClick={handleReload}
            className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 hover:bg-amber-400 transition"
          >
            Refresh
          </button>
        </div>
      )}

      {/* Main Score Hero Card with 4-Layer Concentric Gauge & Laser Scan Beam */}
      <ExtReveal delay={0.05} className="ext-glass relative my-2.5 overflow-hidden rounded-2xl">
        <ScanBeamPass active={loading && !isRestricted} />
        <ExtSpotlight className="rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  SEO &amp; GEO HEALTH
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${
                    scores.overall >= 90
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : scores.overall >= 70
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                  }`}
                >
                  {scores.overall >= 90 ? "OPTIMAL" : scores.overall >= 70 ? "NEEDS REVIEW" : "CRITICAL"}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-display text-3xl font-black text-white tracking-tight nums font-mono">
                  {loading && !pageData ? "..." : <ExtCountUp value={scores.overall} />}
                </span>
                <span className="text-xs font-semibold text-slate-400">/ 100</span>
                <span
                  className="rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider"
                  style={{
                    backgroundColor: scores.gradeColor + "20",
                    color: scores.gradeColor,
                    borderColor: scores.gradeColor + "40",
                    borderWidth: "1px",
                  }}
                >
                  GRADE {loading && !pageData ? "..." : scores.grade}
                </span>
              </div>

              <p className="text-[10px] text-slate-400 truncate">
                {isRestricted
                  ? "Studio offline templates active"
                  : loading && !pageData
                  ? "Extracting DOM, schemas & pixel metrics..."
                  : pageData
                  ? `100-Point Audit • ${pageData.protocol}//${pageData.hostname}`
                  : "Ready to inspect"}
              </p>
            </div>

            {/* Concentric Orbital Dial + Sweeping Arc Gauge */}
            <ComplexRingGauge
              score={scores.overall}
              scanning={loading && !pageData}
              gradeColor={scores.gradeColor}
              size={94}
            />
          </div>

          {/* Tri-Pillar Score Cards */}
          <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-white/10 pt-2.5">
            <div className="rounded-xl border border-white/10 bg-black/35 p-2">
              <div className="flex items-center justify-between text-[8px] font-bold text-slate-400 uppercase">
                <span className="flex items-center gap-1">
                  <FileText className="h-2.5 w-2.5 text-cyan-400" />
                  <span>On-Page</span>
                </span>
                <span className="font-mono text-slate-100 nums">{scores.onPage}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full origin-left rounded-full bg-cyan-400"
                  initial={prefersReduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: scores.onPage / 100 }}
                  transition={EXT_SPRING}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/35 p-2">
              <div className="flex items-center justify-between text-[8px] font-bold text-slate-400 uppercase">
                <span className="flex items-center gap-1">
                  <Code className="h-2.5 w-2.5 text-emerald-400" />
                  <span>Schema</span>
                </span>
                <span className="font-mono text-slate-100 nums">{scores.schemaTechnical}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full origin-left rounded-full bg-emerald-400"
                  initial={prefersReduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: scores.schemaTechnical / 100 }}
                  transition={EXT_SPRING}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/35 p-2">
              <div className="flex items-center justify-between text-[8px] font-bold text-slate-400 uppercase">
                <span className="flex items-center gap-1">
                  <Cpu className="h-2.5 w-2.5 text-violet-400" />
                  <span>GEO AI</span>
                </span>
                <span className="font-mono text-slate-100 nums">{scores.geoAiReadiness}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full origin-left rounded-full bg-violet-400"
                  initial={prefersReduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: scores.geoAiReadiness / 100 }}
                  transition={EXT_SPRING}
                />
              </div>
            </div>
          </div>
        </ExtSpotlight>
      </ExtReveal>

      {/* Google SERP Pixel Budget Card */}
      {pageData && (
        <ExtReveal delay={0.1} className="ext-glass mb-2.5 rounded-xl p-2.5 space-y-2 text-[10px]">
          <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
            <span className="font-bold text-slate-300 uppercase tracking-wider text-[9px]">
              Google SERP Pixel Budget
            </span>
            <span className="text-[9px] text-slate-400">Meta Description Pixel Meter</span>
          </div>

          {/* Title Pixel Meter */}
          <div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="truncate text-slate-400 max-w-[200px]">
                Title: <strong className="text-white font-mono nums">{pageData.title.length}</strong> chars
              </span>
              <span
                className={`font-mono text-[9px] font-bold nums ${
                  titlePx <= TITLE_PIXEL_LIMIT ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {titlePx}px / 580px
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <motion.div
                className={`h-full origin-left rounded-full ${
                  titlePx <= TITLE_PIXEL_LIMIT
                    ? "ext-gradient-bar"
                    : titlePx <= 620
                    ? "bg-amber-500"
                    : "bg-rose-500"
                }`}
                initial={prefersReduced ? false : { scaleX: 0 }}
                animate={{ scaleX: titlePercent / 100 }}
                transition={EXT_SPRING}
              />
            </div>
          </div>

          {/* Meta Description Pixel Meter */}
          <div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="truncate text-slate-400 max-w-[200px]">
                Desc: <strong className="text-white font-mono nums">{pageData.metaDesc.length}</strong> chars
              </span>
              <span
                className={`font-mono text-[9px] font-bold nums ${
                  metaDescPx <= META_DESC_PIXEL_LIMIT ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {metaDescPx}px / 920px
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <motion.div
                className={`h-full origin-left rounded-full ${
                  metaDescPx <= META_DESC_PIXEL_LIMIT ? "ext-gradient-bar" : "bg-rose-500"
                }`}
                initial={prefersReduced ? false : { scaleX: 0 }}
                animate={{ scaleX: metaDescPercent / 100 }}
                transition={EXT_SPRING}
              />
            </div>
          </div>
        </ExtReveal>
      )}

      {/* Neural Signal Pipeline Telemetry */}
      {!isRestricted && (
        <div className="mb-2.5">
          <QuantumConstellationBanner
            titleLen={pageData?.title?.length ?? 0}
            schemasCount={pageData?.schemas?.length ?? 0}
            geoScore={scores.geoAiReadiness}
            isScanning={loading}
          />
        </div>
      )}

      {/* Mini KPI Matrix */}
      <ExtStagger className="grid grid-cols-4 gap-1.5 text-center">
        <ExtStaggerItem>
          <motion.div
            whileHover={prefersReduced ? undefined : { y: -2 }}
            transition={EXT_SPRING}
            className="ext-glass rounded-xl p-2"
          >
            <span className="block text-[8px] font-bold text-slate-400 uppercase">H1 TAGS</span>
            <span
              className={`block text-xs font-bold mt-0.5 font-mono nums ${
                pageData?.h1Elements.length === 1 ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {loading && !pageData ? "..." : pageData ? <ExtCountUp value={pageData.h1Elements.length} /> : 0}
            </span>
          </motion.div>
        </ExtStaggerItem>
        <ExtStaggerItem>
          <motion.div
            whileHover={prefersReduced ? undefined : { y: -2 }}
            transition={EXT_SPRING}
            className="ext-glass rounded-xl p-2"
          >
            <span className="block text-[8px] font-bold text-slate-400 uppercase">SCHEMAS</span>
            <span className="block text-xs font-bold text-emerald-400 mt-0.5 font-mono nums">
              {loading && !pageData ? "..." : pageData ? <ExtCountUp value={pageData.schemas.length} /> : 0}
            </span>
          </motion.div>
        </ExtStaggerItem>
        <ExtStaggerItem>
          <motion.div
            whileHover={prefersReduced ? undefined : { y: -2 }}
            transition={EXT_SPRING}
            className="ext-glass rounded-xl p-2"
          >
            <span className="block text-[8px] font-bold text-slate-400 uppercase">WORDS</span>
            <span
              className={`block text-xs font-bold mt-0.5 font-mono nums ${
                (pageData?.words || 0) >= 450 ? "text-emerald-400" : "text-white"
              }`}
            >
              {loading && !pageData ? "..." : pageData ? <ExtCountUp value={pageData.words} /> : 0}
            </span>
          </motion.div>
        </ExtStaggerItem>
        <ExtStaggerItem>
          <motion.div
            whileHover={prefersReduced ? undefined : { y: -2 }}
            transition={EXT_SPRING}
            className="ext-glass rounded-xl p-2"
          >
            <span className="block text-[8px] font-bold text-slate-400 uppercase">MISSING ALT</span>
            <span
              className={`block text-xs font-bold mt-0.5 font-mono nums ${
                (pageData?.imagesWithoutAlt || 0) === 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {loading && !pageData ? "..." : pageData ? <ExtCountUp value={pageData.imagesWithoutAlt} /> : 0}
            </span>
          </motion.div>
        </ExtStaggerItem>
      </ExtStagger>

      {/* 1-Click Live Visual DOM Overlays */}
      <ExtReveal delay={0.14} className="ext-glass mt-2.5 rounded-xl p-2.5">
        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-2">
          <span className="flex items-center gap-1 font-semibold uppercase tracking-wider text-[9px]">
            <Eye className="h-3 w-3 text-emerald-400" />
            <span>Highlight Live on Page:</span>
          </span>
          <span className="text-[9px] text-slate-400">Instant DOM Badges</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={EXT_SPRING}
            onClick={() => toggleOverlay("headings")}
            className={`relative flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[10px] font-bold transition border ${
              activeOverlays.headings
                ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/50 shadow-[0_0_12px_rgba(16,185,129,0.28)]"
                : "bg-black/35 text-slate-300 border-white/10 hover:bg-white/10"
            }`}
          >
            <Heading className="h-3 w-3" />
            <span>Headings</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={EXT_SPRING}
            onClick={() => toggleOverlay("missingAlts")}
            className={`relative flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[10px] font-bold transition border ${
              activeOverlays.missingAlts
                ? "bg-rose-500/20 text-rose-300 border-rose-400/50 shadow-[0_0_12px_rgba(244,63,94,0.28)]"
                : "bg-black/35 text-slate-300 border-white/10 hover:bg-white/10"
            }`}
          >
            <ImageIcon className="h-3 w-3" />
            <span>Images Alt</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={EXT_SPRING}
            onClick={() => toggleOverlay("schemas")}
            className={`relative flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[10px] font-bold transition border ${
              activeOverlays.schemas
                ? "bg-cyan-500/20 text-cyan-300 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.28)]"
                : "bg-black/35 text-slate-300 border-white/10 hover:bg-white/10"
            }`}
          >
            <Code className="h-3 w-3" />
            <span>Schemas</span>
          </motion.button>
        </div>
      </ExtReveal>

      {/* Primary Action Buttons */}
      <div className="mt-3 space-y-2">
        <motion.button
          type="button"
          whileHover={prefersReduced ? undefined : { y: -1 }}
          whileTap={{ scale: 0.97 }}
          transition={EXT_SPRING}
          onClick={openSidePanel}
          className="ext-gradient-bar ext-shimmer-line flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-950/50 transition"
        >
          <span>Open Full Side Panel Workspace</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </motion.button>

        <a
          href="https://seo-studio-one.vercel.app"
          target="_blank"
          rel="noreferrer"
          className="ext-glass flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-bold text-slate-200 hover:text-white transition"
        >
          <span>Open SEO Studio Cloud Studio</span>
          <ExternalLink className="h-3 w-3 text-slate-400" />
        </a>
      </div>
      </div>
    </div>
    </ExtMotionProvider>
  );
}
