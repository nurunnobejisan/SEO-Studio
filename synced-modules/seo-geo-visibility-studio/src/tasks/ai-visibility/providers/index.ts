import { normalizeDomainHost, summarizeChannelCitations } from '@/lib/hospitality-classifier';
import { buildDeliverableFilename } from '../../shared/filename';
import { RawAiPromptRow } from '../parser';
import { AiVisibilitySummary, normalizeShareOfVoice } from '../transformer';
import { writeAiVisibilityWorkbook } from '../writer';
import { createGeminiProvider } from './gemini';
import { createOpenAiProvider } from './openai';
import { createPerplexityProvider } from './perplexity';
import { buildHospitality20Prompts } from './prompts';
import type {
  AiSearchProvider,
  AiSearchProviderId,
  CompSetBenchmarkRow,
  CompSetHotel,
} from './types';

export * from './types';
export { buildHospitality20Prompts, inferLocationFromPropertyName } from './prompts';
export { createOpenAiProvider } from './openai';
export { createGeminiProvider } from './gemini';
export { createPerplexityProvider } from './perplexity';

const POSITIVE_HOSPITALITY_TERMS = [
  'excellent',
  'outstanding',
  'top-rated',
  'highly rated',
  'best',
  'modern',
  'clean',
  'spacious',
  'friendly',
  'convenient',
  'comfortable',
  'recommended',
  'great',
  'praised',
  'favorite',
  'popular',
  'upscale',
  'renovated',
  'reliable',
  'welcoming',
  'seamless',
  'impressive',
  'luxury',
  'charming',
];

const NEGATIVE_HOSPITALITY_TERMS = [
  'outdated',
  'dated',
  'dirty',
  'noisy',
  'poor',
  'bad',
  'worst',
  'rude',
  'expensive',
  'overpriced',
  'small',
  'cramped',
  'complaint',
  'complaints',
  'slow',
  'avoid',
  'mixed reviews',
  'disappointing',
  'mediocre',
  'uncomfortable',
  'broken',
  'issue',
  'issues',
];

export function getConfiguredProviders(
  selectedIds?: AiSearchProviderId[]
): AiSearchProvider[] {
  const all: AiSearchProvider[] = [
    createOpenAiProvider(),
    createGeminiProvider(),
    createPerplexityProvider(),
  ];
  const filtered =
    selectedIds && selectedIds.length > 0
      ? all.filter((p) => selectedIds.includes(p.id))
      : all;
  return filtered.filter((p) => p.isConfigured());
}

export function extractDomainFromUrl(rawUrl: string): string | null {
  const { host } = normalizeDomainHost(rawUrl);
  if (!host || !host.includes('.')) return null;
  return host;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function countBrandMentions(
  text: string,
  brandName: string,
  brandDomain?: string
): number {
  const cleanName = brandName.trim();
  if (!cleanName && !brandDomain) return 0;

  let count = 0;
  if (cleanName) {
    const exactRe = new RegExp(`\\b${escapeRegex(cleanName)}\\b`, 'gi');
    const exactMatches = text.match(exactRe);
    if (exactMatches) {
      count += exactMatches.length;
    } else {
      // Fallback: match core brand phrase (stripped of "by Marriott" / "by Hilton" suffix)
      const shortened = cleanName.replace(/\bby\s+(marriott|hilton|ihg|hyatt|wyndham)\b/gi, '').trim();
      if (shortened.length >= 6 && shortened !== cleanName) {
        const shortRe = new RegExp(`\\b${escapeRegex(shortened)}\\b`, 'gi');
        count += (text.match(shortRe) ?? []).length;
      }
    }
  }

  if (brandDomain) {
    const { host } = normalizeDomainHost(brandDomain);
    if (host) {
      const domRe = new RegExp(escapeRegex(host), 'gi');
      count += (text.match(domRe) ?? []).length;
    }
  }

  return count;
}

/**
 * Computes a 0-100 Brand Sentiment score anchored at 50 (factual neutral baseline).
 * >50 indicates positive connotation; <50 indicates negative connotation.
 */
export function computeBrandSentimentScore(text: string, brandName: string): number | null {
  const cleanName = brandName.trim();
  if (!cleanName) return null;

  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  const lowerName = cleanName.toLowerCase();
  const shortened = lowerName
    .replace(/\bby\s+(marriott|hilton|ihg|hyatt|wyndham)\b/gi, '')
    .trim();

  const relevantSentences = sentences.filter((s) => {
    const lower = s.toLowerCase();
    return lower.includes(lowerName) || (shortened.length >= 6 && lower.includes(shortened));
  });

  if (relevantSentences.length === 0) return null;

  let posHits = 0;
  let negHits = 0;
  for (const s of relevantSentences) {
    const lower = s.toLowerCase();
    for (const term of POSITIVE_HOSPITALITY_TERMS) {
      if (lower.includes(term)) posHits++;
    }
    for (const term of NEGATIVE_HOSPITALITY_TERMS) {
      if (lower.includes(term)) negHits++;
    }
  }

  // Neutral baseline = 50; each net hit shifts by 6 points, bounded [15, 95]
  const rawScore = 50 + (posHits - negHits) * 6;
  return Math.max(15, Math.min(95, rawScore));
}

export interface RunLiveGeoProbeOptions {
  propertyName: string;
  propertyDomain?: string;
  location?: string;
  compSet?: CompSetHotel[];
  providerIds?: AiSearchProviderId[];
  providers?: AiSearchProvider[];
  concurrency?: number;
}

export interface RunLiveGeoProbeResult {
  outputFilename: string;
  xlsxBuffer: Buffer;
  summary: AiVisibilitySummary & { compSetBenchmarks: CompSetBenchmarkRow[] };
  promptRows: RawAiPromptRow[];
  providersUsed: string[];
  warnings: string[];
}

export async function runLiveGeoProbe(
  options: RunLiveGeoProbeOptions
): Promise<RunLiveGeoProbeResult> {
  const propertyName = options.propertyName.trim();
  if (!propertyName) {
    throw new Error('Property name is required before running a Live 20-Query GEO Probe.');
  }

  const providers = options.providers ?? getConfiguredProviders(options.providerIds);
  if (providers.length === 0) {
    throw new Error(
      'No AI search providers are configured. Set OPENAI_API_KEY, GEMINI_API_KEY, or PERPLEXITY_API_KEY in your environment to run a Live 20-Query Probe.'
    );
  }

  const compSet = (options.compSet ?? [])
    .filter((c) => c.name.trim().length > 0)
    .slice(0, 4);

  const prompts = buildHospitality20Prompts(propertyName, options.location);
  const warnings: string[] = [];

  interface Job {
    provider: AiSearchProvider;
    prompt: (typeof prompts)[number];
  }
  const jobs: Job[] = [];
  for (const provider of providers) {
    for (const prompt of prompts) {
      jobs.push({ provider, prompt });
    }
  }

  const concurrency = Math.max(1, options.concurrency ?? 6);
  const promptRows: RawAiPromptRow[] = [];
  const allCitedUrls = new Set<string>();
  const domainCounts = new Map<string, number>();

  // Track mentions and sentiment for client + each compSet hotel
  const trackedHotels: Array<{ name: string; domain?: string; isClient: boolean }> = [
    { name: propertyName, domain: options.propertyDomain, isClient: true },
    ...compSet.map((c) => ({ name: c.name.trim(), domain: c.domain?.trim(), isClient: false })),
  ];

  const hotelMentionTotals = new Map<string, number>();
  const hotelSentiments = new Map<string, number[]>();
  for (const h of trackedHotels) {
    hotelMentionTotals.set(h.name, 0);
    hotelSentiments.set(h.name, []);
  }

  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const idx = cursor++;
      const job = jobs[idx];
      if (!job) continue;

      try {
        const res = await job.provider.query(job.prompt.prompt, {
          propertyName,
          location: options.location,
        });

        const citedDomains: string[] = [];
        for (const u of res.citedUrls) {
          allCitedUrls.add(u);
          const dom = extractDomainFromUrl(u);
          if (dom) {
            citedDomains.push(dom);
            domainCounts.set(dom, (domainCounts.get(dom) ?? 0) + 1);
          }
        }

        const clientMentions = countBrandMentions(
          res.answerText,
          propertyName,
          options.propertyDomain
        );
        const clientSentiment = computeBrandSentimentScore(res.answerText, propertyName);

        for (const h of trackedHotels) {
          const m = countBrandMentions(res.answerText, h.name, h.domain);
          hotelMentionTotals.set(h.name, (hotelMentionTotals.get(h.name) ?? 0) + m);
          const sent = computeBrandSentimentScore(res.answerText, h.name);
          if (sent !== null) {
            hotelSentiments.get(h.name)?.push(sent);
          }
        }

        promptRows.push({
          prompt: job.prompt.prompt,
          topic: job.prompt.topic,
          platform: job.provider.label,
          mentioned: clientMentions > 0,
          sentimentScore: clientSentiment,
          mentionsCount: clientMentions,
          citedUrls: res.citedUrls,
          citedDomains: Array.from(new Set(citedDomains)),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Provider query failed';
        warnings.push(`${job.provider.label} (${job.prompt.id}): ${msg}`);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, jobs.length) }, () => worker())
  );

  if (promptRows.length === 0) {
    throw new Error(
      `All live GEO probe queries failed. ${warnings[0] ?? 'Check API keys and network connectivity.'}`
    );
  }

  // 1. Visibility Score %
  const visibleCount = promptRows.filter((r) => r.mentioned).length;
  const visibilityScorePct = Math.round((visibleCount / promptRows.length) * 1000) / 10;

  // 2. Client Brand Sentiment (50 neutral baseline)
  const clientSentimentList = hotelSentiments.get(propertyName) ?? [];
  const brandSentimentScore =
    clientSentimentList.length > 0
      ? Math.round(
          (clientSentimentList.reduce((a, b) => a + b, 0) / clientSentimentList.length) * 10
        ) / 10
      : 50;

  // 3. Mentions & Pages Cited
  const brandMentions = hotelMentionTotals.get(propertyName) ?? 0;
  const pagesCited = allCitedUrls.size;

  // 4. Share of Voice (strictly normalized to 100.0%) & CompSet Benchmarks
  const rawSovEntries = trackedHotels.map((h) => ({
    hotelName: h.name,
    mentions: hotelMentionTotals.get(h.name) ?? 0,
    isClient: h.isClient,
  }));
  const shareOfVoice = normalizeShareOfVoice(rawSovEntries);

  const compSetBenchmarks: CompSetBenchmarkRow[] = shareOfVoice.map((entry) => {
    const hotelMeta = trackedHotels.find((h) => h.name === entry.hotelName);
    const sList = hotelSentiments.get(entry.hotelName) ?? [];
    const avgSent =
      sList.length > 0
        ? Math.round((sList.reduce((a, b) => a + b, 0) / sList.length) * 10) / 10
        : null;
    return {
      hotelName: entry.hotelName,
      domain: hotelMeta?.domain,
      isClient: entry.isClient,
      mentions: entry.mentions,
      sovPct: entry.sovPct,
      sentimentScore: avgSent,
    };
  });

  // 5. Cited Domains + Hospitality Channel Breakdown
  const allCitedDomains = Array.from(domainCounts.entries())
    .map(([domain, citations]) => ({ domain, citations }))
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain));
  const channelBreakdown = summarizeChannelCitations(allCitedDomains, {
    propertyName,
    propertyDomain: options.propertyDomain,
  });
  const channelLookup = new Map(
    channelBreakdown.taggedDomains.map((d) => [d.domain, d.channel])
  );
  const top10CitedDomains = allCitedDomains.slice(0, 10).map((d) => ({
    domain: d.domain,
    citations: d.citations,
    channel: channelLookup.get(d.domain),
  }));

  // 6. Topic Visibility Breakdown
  const topicMap = new Map<string, { total: number; visible: number }>();
  for (const r of promptRows) {
    const curr = topicMap.get(r.topic) ?? { total: 0, visible: 0 };
    curr.total += 1;
    if (r.mentioned) curr.visible += 1;
    topicMap.set(r.topic, curr);
  }
  const topicScores = Array.from(topicMap.entries())
    .map(([topic, stats]) => ({
      topic,
      visibilityPct: Math.round((stats.visible / stats.total) * 1000) / 10,
    }))
    .sort((a, b) => b.visibilityPct - a.visibilityPct);

  // 7. Platform Breakdown
  const platformMap = new Map<string, { total: number; visible: number; mentions: number }>();
  for (const r of promptRows) {
    const curr = platformMap.get(r.platform) ?? { total: 0, visible: 0, mentions: 0 };
    curr.total += 1;
    if (r.mentioned) curr.visible += 1;
    curr.mentions += r.mentionsCount;
    platformMap.set(r.platform, curr);
  }
  const platformBreakdown = Array.from(platformMap.entries()).map(([platform, stats]) => ({
    platform,
    visibilityPct: Math.round((stats.visible / stats.total) * 1000) / 10,
    mentions: stats.mentions,
  }));

  const summary: AiVisibilitySummary & { compSetBenchmarks: CompSetBenchmarkRow[] } = {
    propertyName,
    ...(options.propertyDomain ? { propertyDomain: options.propertyDomain } : {}),
    visibilityScorePct,
    brandSentimentScore,
    brandMentions,
    pagesCited,
    shareOfVoice,
    top10CitedDomains,
    channelBreakdown,
    compSetBenchmarks,
    topicScores,
    platformBreakdown,
  };

  const outputFilename = buildDeliverableFilename(propertyName, 'AI Visibility Metrics', 'xlsx');
  const xlsxBuffer = await writeAiVisibilityWorkbook(summary, promptRows);

  return {
    outputFilename,
    xlsxBuffer,
    summary,
    promptRows,
    providersUsed: providers.map((p) => p.label),
    warnings,
  };
}
