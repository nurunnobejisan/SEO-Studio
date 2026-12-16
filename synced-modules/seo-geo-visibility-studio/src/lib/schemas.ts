import { z } from 'zod';

export const LastSeenFallbackModeSchema = z.enum(['when-empty', 'pad-to-3', 'off']);
export type LastSeenFallbackMode = z.infer<typeof LastSeenFallbackModeSchema>;

export const ReportingWindowModeSchema = z.enum(['auto', 'mom', 'qoq', 'yoy', 'custom']);
export type ReportingWindowMode = z.infer<typeof ReportingWindowModeSchema>;

export const ReportingWindowSchema = z.object({
  mode: ReportingWindowModeSchema.default('auto'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD')
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD')
    .optional(),
});

export const ResolvedReportingWindowSchema = z.object({
  mode: ReportingWindowModeSchema,
  startDate: z.string(),
  endDate: z.string(),
  label: z.string(),
});

export const KeywordRankBucketsSchema = z.object({
  top3: z.number().finite().nonnegative(),
  pos4_10: z.number().finite().nonnegative(),
  pos11_20: z.number().finite().nonnegative(),
  pos21_40: z.number().finite().nonnegative(),
});

export const TopKeywordItemSchema = z.object({
  keyword: z.string(),
  ranking: z.number().finite(),
  volume: z.number().finite().nullable(),
  positionGain: z.number().finite().nullable().optional(),
});

export const Slide2KeywordSummarySchema = z.object({
  propertyName: z.string().trim().min(1),
  totalTrackedKeywords: z.number().finite().nonnegative(),
  improvedKeywordsCount: z.number().finite().nonnegative(),
  top10KeywordsCount: z.number().finite().nonnegative(),
  rankBuckets: KeywordRankBucketsSchema,
  topKeywords: z.array(
    z.object({
      keyword: z.string(),
      ranking: z.number().finite(),
      volume: z.number().finite().nullable(),
      positionGain: z.number().finite().nullable(),
    })
  ),
});

export const Slide3BacklinkSummarySchema = z.object({
  propertyName: z.string(),
  projectStartBacklinks: z.number().finite().nullable(),
  projectEndBacklinks: z.number().finite().nullable(),
  backlinksGain: z.number().finite().nullable(),
  projectStartRefDomains: z.number().finite().nullable(),
  projectEndRefDomains: z.number().finite().nonnegative(),
  refDomainsGain: z.number().finite().nullable(),
  highAuthorityCount20to100: z.number().finite().nonnegative(),
  topNewReferringDomains: z.array(z.string()),
  topLostReferringDomains2025: z.array(z.string()),
  topLostReferringDomains: z.array(z.string()).optional(),
  progressAnalysisText: z.string(),
  excludedLowAscoreCount: z.number().finite().nonnegative(),
  excludedBadOrDeadCount: z.number().finite().nonnegative(),
  botBlockedReviewCount: z.number().finite().nonnegative().optional(),
  reportingWindow: ResolvedReportingWindowSchema.optional(),
});

export const ShareOfVoiceEntrySchema = z.object({
  hotelName: z.string(),
  mentions: z.number().finite().nonnegative(),
  sovPct: z.number().finite(),
  isClient: z.boolean(),
});

export const HospitalityChannelSchema = z.enum([
  'Brand Direct',
  'OTA',
  'Editorial & Press',
  'Local & Maps',
]);

export const CitedDomainSchema = z.object({
  domain: z.string(),
  citations: z.number().finite().nonnegative(),
  channel: HospitalityChannelSchema.optional(),
});

export const ChannelCitationBreakdownSchema = z.object({
  brandDirectCitations: z.number().finite().nonnegative(),
  otaCitations: z.number().finite().nonnegative(),
  editorialPressCitations: z.number().finite().nonnegative(),
  localMapsCitations: z.number().finite().nonnegative(),
  totalCitations: z.number().finite().nonnegative(),
  brandDirectPct: z.number().finite().nonnegative(),
  otaPct: z.number().finite().nonnegative(),
  editorialPressPct: z.number().finite().nonnegative(),
  localMapsPct: z.number().finite().nonnegative(),
  directVsOtaSharePct: z.number().finite().nonnegative(),
  taggedDomains: z.array(
    z.object({
      domain: z.string(),
      citations: z.number().finite().nonnegative(),
      channel: HospitalityChannelSchema,
    })
  ),
});

export const TopicScoreSchema = z.object({
  topic: z.string(),
  visibilityPct: z.number().finite(),
});

export const PlatformBreakdownSchema = z.object({
  platform: z.string(),
  visibilityPct: z.number().finite(),
  mentions: z.number().finite().nonnegative(),
});

export const SlideImageSchema = z.object({
  dataUrl: z.string().min(1),
  width: z.number().finite().positive().optional(),
  height: z.number().finite().positive().optional(),
});

export const CompSetHotelSchema = z.object({
  name: z.string().trim().min(1),
  domain: z.string().trim().optional(),
});

export const CompSetBenchmarkRowSchema = z.object({
  hotelName: z.string(),
  domain: z.string().optional(),
  isClient: z.boolean(),
  mentions: z.number().finite().nonnegative(),
  sovPct: z.number().finite(),
  sentimentScore: z.number().finite().nullable(),
});

export const AgencyBrandingSchema = z.object({
  agencyName: z.string().trim().max(80).optional(),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#?[0-9a-fA-F]{6}$/, 'primaryColor must be a 6-digit hex color')
    .optional(),
  logoUrl: z.string().trim().max(500).optional(),
});

export const AiVisibilitySummarySchema = z.object({
  propertyName: z.string().trim().min(1, 'Property name is required.'),
  propertyDomain: z.string().optional(),
  visibilityScorePct: z.number().finite(),
  brandSentimentScore: z.number().finite().nullable(),
  brandMentions: z.number().finite().nonnegative(),
  pagesCited: z.number().finite().nonnegative(),
  shareOfVoice: z.array(ShareOfVoiceEntrySchema),
  top10CitedDomains: z.array(CitedDomainSchema),
  channelBreakdown: ChannelCitationBreakdownSchema.optional(),
  compSetBenchmarks: z.array(CompSetBenchmarkRowSchema).optional(),
  topicScores: z.array(TopicScoreSchema),
  platformBreakdown: z.array(PlatformBreakdownSchema),
});

export const FinalSeoGeoPayloadSchema = z.object({
  propertyName: z.string().trim().min(1, 'Please select a property before generating the Final SEO/GEO Report.'),
  compSet: z.array(CompSetHotelSchema).max(4).optional(),
  agencyBranding: AgencyBrandingSchema.optional(),
  topKeywords: z.array(TopKeywordItemSchema),
  rankBuckets: KeywordRankBucketsSchema.optional(),
  backlinks: Slide3BacklinkSummarySchema,
  aiVisibility: z.object({
    visibilityScorePct: z.number().finite(),
    brandSentimentScore: z.number().finite().nullable(),
    brandMentions: z.number().finite().nonnegative(),
    pagesCited: z.number().finite().nonnegative(),
    slide4Image: SlideImageSchema.nullable().optional(),
    slide5Image: SlideImageSchema.nullable().optional(),
    slide6Image: SlideImageSchema.nullable().optional(),
    shareOfVoice: z.array(
      z.object({
        hotelName: z.string(),
        sovPct: z.number().finite(),
        isClient: z.boolean(),
      })
    ),
    top10CitedDomains: z.array(CitedDomainSchema),
    channelBreakdown: ChannelCitationBreakdownSchema.optional(),
    compSetBenchmarks: z.array(CompSetBenchmarkRowSchema).optional(),
    topicScores: z.array(TopicScoreSchema),
  }),
});

export const AiVisibilityLiveProbeRequestSchema = z.object({
  mode: z.literal('live-probe'),
  propertyName: z.string().trim().min(1, 'Property name is required.'),
  propertyDomain: z.string().trim().optional(),
  location: z.string().trim().optional(),
  compSet: z.array(CompSetHotelSchema).max(4).optional(),
  providerIds: z.array(z.enum(['openai', 'gemini', 'perplexity'])).optional(),
});

export const AiVisibilityExtractedTextRequestSchema = z.object({
  propertyName: z.string().trim().min(1, 'Property name is required.'),
  extractedText: z.string(),
  filename: z.string().optional(),
});

export const AiVisibilitySummaryRebuildRequestSchema = z.object({
  summary: AiVisibilitySummarySchema,
});

export const AiVisibilityJsonRequestSchema = z.union([
  AiVisibilityLiveProbeRequestSchema,
  AiVisibilityExtractedTextRequestSchema,
  AiVisibilitySummaryRebuildRequestSchema,
]);

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'Invalid request payload.';
  const path = first.path.length > 0 ? `${first.path.join('.')}: ` : '';
  return `${path}${first.message}`;
}
