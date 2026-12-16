export const AI_VISIBILITY_TARGET_PCT = 30;
export const SENTIMENT_NEUTRAL_BASELINE = 50;

export const AI_PLATFORMS = ['ChatGPT', 'Perplexity', 'Gemini', 'Google AI Overviews'] as const;

export const AI_HEADER_ALIASES = {
  prompt: ['prompt', 'query', 'guest query', 'question', 'search prompt'],
  topic: ['topic', 'category', 'intent', 'guest topic', 'theme'],
  platform: ['platform', 'engine', 'ai platform', 'llm', 'model'],
  mentioned: ['mentioned', 'brand mentioned', 'is mentioned', 'visible', 'visibility'],
  sentiment: ['sentiment', 'brand sentiment', 'sentiment score', 'tone'],
  mentionsCount: ['mentions', 'brand mentions', 'mention count'],
  citedUrl: ['cited url', 'citation url', 'source url', 'url', 'page cited'],
  citedDomain: ['cited domain', 'citation domain', 'source domain', 'domain'],
  competitor: ['competitor', 'hotel', 'hotel name', 'property', 'brand'],
  competitorMentions: ['competitor mentions', 'sov mentions', 'share mentions', 'mentions'],
} satisfies Record<string, string[]>;
