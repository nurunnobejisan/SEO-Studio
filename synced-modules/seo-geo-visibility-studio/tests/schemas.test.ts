import { describe, expect, it } from 'vitest';
import {
  AiVisibilityExtractedTextRequestSchema,
  AiVisibilitySummaryRebuildRequestSchema,
  FinalSeoGeoPayloadSchema,
  LastSeenFallbackModeSchema,
  formatZodError,
} from '@/lib/schemas';
import { buildDemoReportPayload } from '@/tasks/final-report/sampleData';

describe('Zod Runtime Validation Schemas', () => {
  it('accepts a valid FinalSeoGeoPayload from buildDemoReportPayload', () => {
    const payload = buildDemoReportPayload('hilton-garden-inn-bloomington');
    const parsed = FinalSeoGeoPayloadSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
  });

  it('rejects FinalSeoGeoPayload with empty propertyName and formats error cleanly', () => {
    const payload = { ...buildDemoReportPayload(), propertyName: '   ' };
    const parsed = FinalSeoGeoPayloadSchema.safeParse(payload);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(formatZodError(parsed.error)).toContain('propertyName');
    }
  });

  it('validates LastSeenFallbackMode enum strictly', () => {
    expect(LastSeenFallbackModeSchema.safeParse('when-empty').success).toBe(true);
    expect(LastSeenFallbackModeSchema.safeParse('pad-to-3').success).toBe(true);
    expect(LastSeenFallbackModeSchema.safeParse('off').success).toBe(true);
    expect(LastSeenFallbackModeSchema.safeParse('invalid-mode').success).toBe(false);
  });

  it('validates AI Visibility JSON request modes', () => {
    expect(
      AiVisibilityExtractedTextRequestSchema.safeParse({
        propertyName: 'Hilton Garden Inn Bloomington',
        extractedText: 'AI Visibility 42%',
        filename: 'report.pdf',
      }).success
    ).toBe(true);

    expect(
      AiVisibilitySummaryRebuildRequestSchema.safeParse({
        summary: {
          propertyName: 'Hilton Garden Inn Bloomington',
          visibilityScorePct: 42.5,
          brandSentimentScore: 68,
          brandMentions: 120,
          pagesCited: 14,
          shareOfVoice: [],
          top10CitedDomains: [],
          topicScores: [],
          platformBreakdown: [],
        },
      }).success
    ).toBe(true);
  });
});
