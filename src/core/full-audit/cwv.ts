/**
 * Desktop & Mobile Core Web Vitals builder for Full Website Audit reports.
 *
 * Uses Google PageSpeed Insights v5 (CrUX field distributions + p75 metrics)
 * queried in parallel (`strategy=desktop` & `strategy=mobile`) when available,
 * and falls back cleanly to distinct Desktop vs. 4G Mobile crawl-heuristic
 * models so Desktop and Mobile never reuse the same flat distribution.
 */

import type {
  CoreWebVitalsDeviceSnapshot,
  CoreWebVitalsMetricShare,
  CoreWebVitalsReport,
} from "./types.ts";

export interface LocalCwvInput {
  responseTimeMs: number;
  hasCompression: boolean;
  totalImages: number;
  unsizedCount: number;
  oversizedCount: number;
  legacyFormatCount: number;
  scriptCount: number;
  wordCount: number;
  hasViewportTag: boolean;
}

interface PsiDistributionBucket {
  min?: number;
  max?: number;
  proportion?: number;
}

interface PsiMetricEntry {
  percentile?: number;
  distributions?: PsiDistributionBucket[];
}

export interface PsiApiResponse {
  loadingExperience?: {
    metrics?: Record<string, PsiMetricEntry | undefined>;
  };
  originLoadingExperience?: {
    metrics?: Record<string, PsiMetricEntry | undefined>;
  };
}

export type PsiStrategyFetcher = (
  targetUrl: string,
  strategy: "desktop" | "mobile",
) => Promise<PsiApiResponse | null>;

const PSI_TIMEOUT_MS = 4000;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Normalizes three continuous weights into integer percentages that sum to 100.
 */
function normalizeTriple(good: number, needsWork: number, poor: number): {
  goodPct: number;
  needsWorkPct: number;
  poorPct: number;
} {
  const gRaw = Math.max(0, good);
  const nRaw = Math.max(0, needsWork);
  const pRaw = Math.max(0, poor);
  const sum = gRaw + nRaw + pRaw;
  if (sum <= 0) {
    return { goodPct: 50, needsWorkPct: 35, poorPct: 15 };
  }

  const exact = [(gRaw / sum) * 100, (nRaw / sum) * 100, (pRaw / sum) * 100];
  const floored = exact.map((v) => Math.floor(v));
  let remainder = 100 - (floored[0]! + floored[1]! + floored[2]!);
  const order = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx]! }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floored[order[i]!.idx]! += 1;
    remainder -= 1;
  }

  return {
    goodPct: floored[0]!,
    needsWorkPct: floored[1]!,
    poorPct: floored[2]!,
  };
}

function buildShare(
  label: "LCP" | "INP" | "CLS",
  good: number,
  needsWork: number,
  poor: number,
  measuredValue: string,
): CoreWebVitalsMetricShare {
  const normalized = normalizeTriple(good, needsWork, poor);
  return {
    label,
    ...normalized,
    measuredValue,
  };
}

function parseCruxMetric(
  metrics: Record<string, PsiMetricEntry | undefined> | undefined,
  key: string,
  label: "LCP" | "INP" | "CLS",
  formatPercentile: (percentile: number) => string,
): CoreWebVitalsMetricShare | null {
  const entry = metrics?.[key];
  const dist = entry?.distributions;
  if (!dist || dist.length < 3 || typeof entry?.percentile !== "number") {
    return null;
  }
  const good = (dist[0]?.proportion ?? 0) * 100;
  const needsWork = (dist[1]?.proportion ?? 0) * 100;
  const poor = (dist[2]?.proportion ?? 0) * 100;
  if (good + needsWork + poor <= 0) {
    return null;
  }
  return buildShare(label, good, needsWork, poor, formatPercentile(entry.percentile));
}

export function parsePsiCruxSnapshot(
  payload: PsiApiResponse | null | undefined,
  device: "desktop" | "mobile",
): CoreWebVitalsDeviceSnapshot | null {
  if (!payload) return null;
  const metricsMap =
    payload.loadingExperience?.metrics ?? payload.originLoadingExperience?.metrics;
  if (!metricsMap) return null;

  const lcp = parseCruxMetric(
    metricsMap,
    "LARGEST_CONTENTFUL_PAINT_MS",
    "LCP",
    (p) => `${(p / 1000).toFixed(1)}s p75`,
  );
  const inp = parseCruxMetric(
    metricsMap,
    "INTERACTION_TO_NEXT_PAINT",
    "INP",
    (p) => `${Math.round(p)} ms p75`,
  );
  const cls = parseCruxMetric(
    metricsMap,
    "CUMULATIVE_LAYOUT_SHIFT_SCORE",
    "CLS",
    (p) => `${(p / 100).toFixed(2)} p75`,
  );

  if (!lcp || !inp || !cls) return null;
  return {
    device,
    provenance: "measured",
    metrics: [lcp, inp, cls],
  };
}

export async function defaultPsiFetcher(
  targetUrl: string,
  strategy: "desktop" | "mobile",
): Promise<PsiApiResponse | null> {
  const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", targetUrl);
  endpoint.searchParams.set("strategy", strategy);
  endpoint.searchParams.set("category", "performance");
  const apiKey =
    process.env.PAGESPEED_API_KEY?.trim() ||
    process.env.GOOGLE_PAGESPEED_API_KEY?.trim();
  if (apiKey) {
    endpoint.searchParams.set("key", apiKey);
  }

  const response = await fetch(endpoint.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(PSI_TIMEOUT_MS),
  });
  if (!response.ok) {
    return null;
  }
  return (await response.json()) as PsiApiResponse;
}

/**
 * Deterministic distinct Desktop and 4G Mobile local crawl heuristic models.
 * Ensures Mobile reflects 4G latency penalties, throttled CPU main-thread weighting,
 * and mobile viewport layout-shift sensitivity compared to Desktop broadband.
 */
export function buildLocalCoreWebVitals(input: LocalCwvInput): CoreWebVitalsReport {
  const rtt = Math.max(40, Math.round(input.responseTimeMs || 0));
  const totalImages = Math.max(0, Math.round(input.totalImages || 0));
  const unsized = clamp(Math.round(input.unsizedCount || 0), 0, Math.max(totalImages, 200));
  const oversized = Math.max(0, Math.round(input.oversizedCount || 0));
  const legacyImages = clamp(Math.round(input.legacyFormatCount || 0), 0, Math.max(totalImages, 200));
  const scripts = clamp(Math.round(input.scriptCount || 0), 0, 80);
  const words = clamp(Math.round(input.wordCount || 0), 0, 20_000);

  // --- Desktop model (broadband, multi-core desktop CPU, wide viewport) ---
  const desktopLcpGoodBase = rtt < 400 ? 84 : rtt < 900 ? 58 : 28;
  const desktopLcpPenalty = (input.hasCompression ? 0 : 8) + Math.min(8, Math.floor(legacyImages / 4));
  const desktopLcpGood = clamp(desktopLcpGoodBase - desktopLcpPenalty, 22, 92);
  const desktopLcpPoor = clamp(
    (rtt < 400 ? 4 : rtt < 900 ? 14 : 32) + (input.hasCompression ? 0 : 6),
    2,
    55,
  );
  const desktopLcpWarn = clamp(100 - desktopLcpGood - desktopLcpPoor, 2, 70);

  const desktopInpGood = clamp(
    (input.hasCompression ? 88 : 66) - Math.min(12, Math.round(scripts * 0.8)),
    32,
    95,
  );
  const desktopInpPoor = clamp((input.hasCompression ? 2 : 10) + Math.min(8, Math.floor(scripts / 4)), 2, 40);
  const desktopInpWarn = clamp(100 - desktopInpGood - desktopInpPoor, 2, 60);

  const desktopClsPenalty = Math.min(26, unsized * 2 + (oversized > 0 ? 14 : 0));
  const desktopClsGood = clamp(92 - desktopClsPenalty, 36, 96);
  const desktopClsPoor = clamp(2 + Math.min(18, Math.floor(unsized * 0.7) + (oversized > 0 ? 6 : 0)), 2, 42);
  const desktopClsWarn = clamp(100 - desktopClsGood - desktopClsPoor, 2, 55);

  const desktop: CoreWebVitalsDeviceSnapshot = {
    device: "desktop",
    provenance: "estimated",
    metrics: [
      buildShare(
        "LCP",
        desktopLcpGood,
        desktopLcpWarn,
        desktopLcpPoor,
        `${Math.round(input.responseTimeMs || 0)} ms TTFB · Desktop`,
      ),
      buildShare(
        "INP",
        desktopInpGood,
        desktopInpWarn,
        desktopInpPoor,
        `${input.hasCompression ? "Compressed" : "Uncompressed"} · Desktop`,
      ),
      buildShare(
        "CLS",
        desktopClsGood,
        desktopClsWarn,
        desktopClsPoor,
        `${totalImages} imgs · Desktop`,
      ),
    ],
  };

  // --- Mobile model (+350–600 ms 4G RTT penalty, throttled mobile CPU, narrow mobile viewport) ---
  const mobileRttPenaltyMs = 450 + Math.min(150, Math.round(totalImages * 1.5)); // +450..600ms 4G penalty
  const mobileImageWeightMs = Math.min(1600, legacyImages * 45 + totalImages * 12);
  const mobileEstLcpSec = Math.max(
    1.1,
    Number(
      ((rtt + mobileRttPenaltyMs + (input.hasCompression ? 750 : 1450) + mobileImageWeightMs) / 1000).toFixed(1),
    ),
  );
  const mobileLcpDrop = clamp(16 + (input.hasCompression ? 0 : 4) + Math.min(8, Math.floor(legacyImages / 5)), 14, 28);
  const mobileLcpGood = clamp(desktop.metrics[0]!.goodPct - mobileLcpDrop, 12, 74);
  const mobileLcpPoor = clamp(
    desktop.metrics[0]!.poorPct + Math.round(mobileLcpDrop * 0.6) + 2,
    8,
    70,
  );
  const mobileLcpWarn = Math.max(4, 100 - mobileLcpGood - mobileLcpPoor);

  const mobileInpMs = Math.round(
    95 + (input.hasCompression ? 0 : 75) + scripts * 14 + Math.min(120, Math.round(words / 40)),
  );
  const mobileInpDrop = clamp(14 + Math.min(14, Math.floor(scripts * 1.2) + (input.hasCompression ? 0 : 4)), 14, 30);
  const mobileInpGood = clamp(desktop.metrics[1]!.goodPct - mobileInpDrop, 16, 76);
  const mobileInpPoor = clamp(
    desktop.metrics[1]!.poorPct + Math.round(mobileInpDrop * 0.55) + 2,
    6,
    62,
  );
  const mobileInpWarn = Math.max(4, 100 - mobileInpGood - mobileInpPoor);

  const viewportPenalty = input.hasViewportTag ? 0 : 14;
  const mobileClsDrop = clamp(
    8 + Math.min(16, Math.round(unsized * 1.4) + viewportPenalty + (totalImages > 20 ? 4 : 0)),
    8,
    28,
  );
  const mobileClsGood = clamp(desktop.metrics[2]!.goodPct - mobileClsDrop, 18, 84);
  const mobileClsPoor = clamp(
    desktop.metrics[2]!.poorPct + Math.round(mobileClsDrop * 0.55) + 2,
    5,
    56,
  );
  const mobileClsWarn = Math.max(4, 100 - mobileClsGood - mobileClsPoor);

  const mobile: CoreWebVitalsDeviceSnapshot = {
    device: "mobile",
    provenance: "estimated",
    metrics: [
      buildShare(
        "LCP",
        mobileLcpGood,
        mobileLcpWarn,
        mobileLcpPoor,
        `${mobileEstLcpSec.toFixed(1)}s est. · 4G Mobile`,
      ),
      buildShare(
        "INP",
        mobileInpGood,
        mobileInpWarn,
        mobileInpPoor,
        `~${mobileInpMs} ms (4×) · Mobile CPU`,
      ),
      buildShare(
        "CLS",
        mobileClsGood,
        mobileClsWarn,
        mobileClsPoor,
        `${totalImages} imgs · Mobile viewport`,
      ),
    ],
  };

  return {
    provenance: "estimated",
    source: "local-heuristic",
    desktop,
    mobile,
  };
}

export async function resolveCoreWebVitals(options: {
  targetUrl: string;
  offline: boolean;
  localInput: LocalCwvInput;
  psiFetcher?: PsiStrategyFetcher;
}): Promise<CoreWebVitalsReport> {
  const local = buildLocalCoreWebVitals(options.localInput);

  const shouldQueryPsi =
    Boolean(options.psiFetcher) ||
    (!options.offline && process.env.DISABLE_PAGESPEED_API !== "true");

  if (!shouldQueryPsi) {
    return local;
  }

  const fetcher = options.psiFetcher ?? defaultPsiFetcher;
  const [desktopResult, mobileResult] = await Promise.allSettled([
    fetcher(options.targetUrl, "desktop"),
    fetcher(options.targetUrl, "mobile"),
  ]);

  const desktopCrux =
    desktopResult.status === "fulfilled"
      ? parsePsiCruxSnapshot(desktopResult.value, "desktop")
      : null;
  const mobileCrux =
    mobileResult.status === "fulfilled"
      ? parsePsiCruxSnapshot(mobileResult.value, "mobile")
      : null;

  if (desktopCrux && mobileCrux) {
    return {
      provenance: "measured",
      source: "crux-psi",
      desktop: desktopCrux,
      mobile: mobileCrux,
    };
  }

  if (desktopCrux || mobileCrux) {
    return {
      provenance: "estimated",
      source: "local-heuristic",
      desktop: desktopCrux ?? local.desktop,
      mobile: mobileCrux ?? local.mobile,
    };
  }

  return local;
}
