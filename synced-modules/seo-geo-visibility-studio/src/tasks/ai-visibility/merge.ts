import { summarizeChannelCitations } from '@/lib/hospitality-classifier';
import { AiVisibilitySummary, normalizeShareOfVoice } from './transformer';

/**
 * Pure merge helper for combining multiple partial AI Visibility extractions
 * across screenshots, PDFs, and spreadsheets (safe for both client and server).
 */
export function mergeAiVisibilitySummaries(
  propertyName: string,
  partials: Array<Partial<AiVisibilitySummary>>
): AiVisibilitySummary {
  let visibilityScorePct = 0;
  let brandSentimentScore: number | null = null;
  let brandMentions = 0;
  let pagesCited = 0;
  const sovMap = new Map<string, { hotelName: string; mentions: number; isClient: boolean }>();
  const domainMap = new Map<string, number>();
  const topicMap = new Map<string, number>();

  for (const p of partials) {
    if (typeof p.visibilityScorePct === 'number' && p.visibilityScorePct > 0) {
      visibilityScorePct = p.visibilityScorePct;
    }
    if (typeof p.brandSentimentScore === 'number') {
      brandSentimentScore = p.brandSentimentScore;
    }
    if (typeof p.brandMentions === 'number' && p.brandMentions > 0) {
      brandMentions = Math.max(brandMentions, p.brandMentions);
    }
    if (typeof p.pagesCited === 'number' && p.pagesCited > 0) {
      pagesCited = Math.max(pagesCited, p.pagesCited);
    }
    for (const s of p.shareOfVoice ?? []) {
      sovMap.set(s.hotelName.toLowerCase(), {
        hotelName: s.hotelName,
        mentions: s.mentions || s.sovPct,
        isClient: s.isClient,
      });
    }
    for (const d of p.top10CitedDomains ?? []) {
      domainMap.set(d.domain, Math.max(domainMap.get(d.domain) ?? 0, d.citations));
    }
    for (const t of p.topicScores ?? []) {
      topicMap.set(t.topic, t.visibilityPct);
    }
  }

  const top10Raw = Array.from(domainMap.entries())
    .map(([domain, citations]) => ({ domain, citations }))
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain))
    .slice(0, 10);
  const channelBreakdown = summarizeChannelCitations(top10Raw, { propertyName });
  const channelLookup = new Map(
    channelBreakdown.taggedDomains.map((d) => [d.domain, d.channel])
  );

  return {
    propertyName,
    visibilityScorePct,
    brandSentimentScore,
    brandMentions,
    pagesCited,
    shareOfVoice: normalizeShareOfVoice(Array.from(sovMap.values())),
    top10CitedDomains: top10Raw.map((d) => ({
      ...d,
      channel: channelLookup.get(d.domain),
    })),
    channelBreakdown,
    topicScores: Array.from(topicMap.entries())
      .map(([topic, visibilityPct]) => ({ topic, visibilityPct }))
      .sort((a, b) => b.visibilityPct - a.visibilityPct),
    platformBreakdown: [],
  };
}
