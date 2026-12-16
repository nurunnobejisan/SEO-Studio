export type AiSearchProviderId = 'openai' | 'gemini' | 'perplexity';

export interface HospitalityProbePrompt {
  id: string;
  topic: string;
  prompt: string;
}

export interface ProviderQueryContext {
  propertyName: string;
  location?: string;
}

export interface ProviderRawAnswer {
  answerText: string;
  citedUrls: string[];
}

export interface AiSearchProvider {
  id: AiSearchProviderId;
  label: string;
  isConfigured: () => boolean;
  query: (prompt: string, context: ProviderQueryContext) => Promise<ProviderRawAnswer>;
}

export interface CompSetHotel {
  name: string;
  domain?: string;
}

export interface CompSetBenchmarkRow {
  hotelName: string;
  domain?: string;
  isClient: boolean;
  mentions: number;
  sovPct: number;
  sentimentScore: number | null;
}

export interface AgencyBranding {
  agencyName?: string;
  primaryColor?: string; // Hex color e.g. "#4E2D82"
  logoUrl?: string;
}
