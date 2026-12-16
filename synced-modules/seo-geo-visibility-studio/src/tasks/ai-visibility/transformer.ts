import {
  ChannelCitationBreakdown,
  HospitalityChannel,
  summarizeChannelCitations,
} from '@/lib/hospitality-classifier';
import { AiVisibilityParseResult, RawCompetitorMention } from './parser';
import type { CompSetBenchmarkRow } from './providers/types';

export interface ShareOfVoiceEntry {
  hotelName: string;
  mentions: number;
  sovPct: number;
  isClient: boolean;
}

export interface AiVisibilitySummary {
  propertyName: string;
  propertyDomain?: string;
  visibilityScorePct: number; // Target > 30%
  brandSentimentScore: number | null; // 0–100; 50 = neutral factual
  brandMentions: number;
  pagesCited: number;
  shareOfVoice: ShareOfVoiceEntry[];
  top10CitedDomains: Array<{
    domain: string;
    citations: number;
    channel?: HospitalityChannel;
  }>;
  channelBreakdown?: ChannelCitationBreakdown;
  compSetBenchmarks?: CompSetBenchmarkRow[];
  topicScores: Array<{ topic: string; visibilityPct: number }>;
  platformBreakdown: Array<{ platform: string; visibilityPct: number; mentions: number }>;
}

/**
 * Normalizes competitor mentions into Share of Voice percentages summing strictly to 100.0%.
 */
export function normalizeShareOfVoice(entries: RawCompetitorMention[]): ShareOfVoiceEntry[] {
  const positiveEntries = entries.filter((e) => e.mentions >= 0);
  const totalMentions = positiveEntries.reduce((sum, e) => sum + e.mentions, 0);

  if (positiveEntries.length === 0 || totalMentions <= 0) {
    return positiveEntries.map((e) => ({
      hotelName: e.hotelName,
      mentions: e.mentions,
      sovPct: 0,
      isClient: e.isClient,
    }));
  }

  const rawPcts = positiveEntries.map((e) => (e.mentions / totalMentions) * 100);
  const rounded = rawPcts.map((p) => Math.round(p * 10) / 10);
  const diff = Math.round((100 - rounded.reduce((a, b) => a + b, 0)) * 10) / 10;

  if (diff !== 0 && rounded.length > 0) {
    let maxIdx = 0;
    for (let i = 1; i < rounded.length; i++) {
      if ((rounded[i] ?? 0) > (rounded[maxIdx] ?? 0)) maxIdx = i;
    }
    rounded[maxIdx] = Math.round(((rounded[maxIdx] ?? 0) + diff) * 10) / 10;
  }

  return positiveEntries
    .map((e, idx) => ({
      hotelName: e.hotelName,
      mentions: e.mentions,
      sovPct: rounded[idx] ?? 0,
      isClient: e.isClient,
    }))
    .sort((a, b) => b.sovPct - a.sovPct);
}

export function transformAiVisibility(
  propertyName: string,
  parsed: AiVisibilityParseResult,
  propertyDomain?: string
): AiVisibilitySummary {
  const { promptRows, competitorMentions, explicitCitedDomains, explicitTopics } = parsed;

  // 1. Visibility Score %
  let visibilityScorePct = 0;
  if (promptRows.length > 0) {
    const visibleCount = promptRows.filter((r) => r.mentioned).length;
    visibilityScorePct = Math.round((visibleCount / promptRows.length) * 1000) / 10;
  } else if (explicitTopics.length > 0) {
    const avg =
      explicitTopics.reduce((sum, t) => sum + t.visibilityPct, 0) / explicitTopics.length;
    visibilityScorePct = Math.round(avg * 10) / 10;
  }

  // 2. Brand Sentiment (0–100; 50 = factual neutral)
  const sentimentValues = promptRows
    .map((r) => r.sentimentScore)
    .filter((v): v is number => v !== null);
  const brandSentimentScore =
    sentimentValues.length > 0
      ? Math.round((sentimentValues.reduce((a, b) => a + b, 0) / sentimentValues.length) * 10) / 10
      : null;

  // 3. Brand Mentions & Unique Cited URLs
  const brandMentions = promptRows.reduce((sum, r) => sum + r.mentionsCount, 0);
  const uniqueUrls = new Set<string>();
  promptRows.forEach((r) => r.citedUrls.forEach((u) => uniqueUrls.add(u)));
  const pagesCited = uniqueUrls.size;

  // 4. Share of Voice
  const sovPool =
    competitorMentions.length > 0
      ? competitorMentions
      : [{ hotelName: propertyName, mentions: brandMentions, isClient: true }];
  const shareOfVoice = normalizeShareOfVoice(sovPool);

  // 5. Top 10 Cited Domains
  const domainCounts = new Map<string, number>();
  if (explicitCitedDomains.length > 0) {
    explicitCitedDomains.forEach((d) => {
      domainCounts.set(d.domain, (domainCounts.get(d.domain) ?? 0) + d.citations);
    });
  } else {
    promptRows.forEach((r) => {
      r.citedDomains.forEach((d) => {
        domainCounts.set(d, (domainCounts.get(d) ?? 0) + 1);
      });
    });
  }
  const allCitedDomains = Array.from(domainCounts.entries())
    .map(([domain, citations]) => ({ domain, citations }))
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain));

  const channelBreakdown = summarizeChannelCitations(allCitedDomains, {
    propertyName,
    propertyDomain,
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
  let topicScores: Array<{ topic: string; visibilityPct: number }> = [];
  if (explicitTopics.length > 0) {
    topicScores = [...explicitTopics].sort((a, b) => b.visibilityPct - a.visibilityPct);
  } else {
    const topicMap = new Map<string, { total: number; visible: number }>();
    promptRows.forEach((r) => {
      const curr = topicMap.get(r.topic) ?? { total: 0, visible: 0 };
      curr.total += 1;
      if (r.mentioned) curr.visible += 1;
      topicMap.set(r.topic, curr);
    });
    topicScores = Array.from(topicMap.entries())
      .map(([topic, stats]) => ({
        topic,
        visibilityPct: Math.round((stats.visible / stats.total) * 1000) / 10,
      }))
      .sort((a, b) => b.visibilityPct - a.visibilityPct);
  }

  // 7. Platform Breakdown
  const platformMap = new Map<string, { total: number; visible: number; mentions: number }>();
  promptRows.forEach((r) => {
    const curr = platformMap.get(r.platform) ?? { total: 0, visible: 0, mentions: 0 };
    curr.total += 1;
    if (r.mentioned) curr.visible += 1;
    curr.mentions += r.mentionsCount;
    platformMap.set(r.platform, curr);
  });
  const platformBreakdown = Array.from(platformMap.entries()).map(([platform, stats]) => ({
    platform,
    visibilityPct: Math.round((stats.visible / stats.total) * 1000) / 10,
    mentions: stats.mentions,
  }));

  return {
    propertyName,
    ...(propertyDomain ? { propertyDomain } : {}),
    visibilityScorePct,
    brandSentimentScore,
    brandMentions,
    pagesCited,
    shareOfVoice,
    top10CitedDomains,
    channelBreakdown,
    topicScores,
    platformBreakdown,
  };
}
