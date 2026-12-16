import { extractText } from 'unpdf';
import { AiVisibilitySummary, normalizeShareOfVoice } from './transformer';
export { mergeAiVisibilitySummaries } from './merge';

export interface MediaInputFile {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  ocrText?: string;
}

/**
 * Extracts readable text from a PDF buffer using unpdf (serverless-compatible).
 */
export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  const result = await extractText(new Uint8Array(buffer), { mergePages: true });
  if (typeof result.text === 'string') {
    return result.text;
  }
  if (Array.isArray(result.text)) {
    return (result.text as string[]).join('\n');
  }
  return '';
}

/**
 * Optional Gemini Vision extraction when GEMINI_API_KEY / GOOGLE_API_KEY is available.
 * Never fabricates missing numbers: instructs the model to return null for unseen fields.
 */
export async function extractWithGeminiVision(
  files: MediaInputFile[],
  propertyName: string,
  apiKey: string
): Promise<Partial<AiVisibilitySummary> | null> {
  const parts: Array<Record<string, unknown>> = [
    {
      text: `You are extracting AI Visibility (GEO) report metrics for the hotel "${propertyName}".
Inspect the attached screenshot(s) and/or PDF(s) and return ONLY strict JSON matching this shape:
{
  "visibilityScorePct": number | null,
  "brandSentimentScore": number | null,
  "brandMentions": number | null,
  "pagesCited": number | null,
  "shareOfVoice": [{"hotelName": string, "mentions": number, "sovPct": number, "isClient": boolean}],
  "top10CitedDomains": [{"domain": string, "citations": number}],
  "topicScores": [{"topic": string, "visibilityPct": number}]
}
Rules:
- Extract ONLY values explicitly visible in the uploaded images/PDFs.
- Use null or [] for anything not visible. NEVER guess or fabricate metrics.
- Return raw JSON only (no markdown code fences).`,
    },
  ];

  for (const f of files) {
    parts.push({
      inline_data: {
        mime_type: f.mimeType,
        data: f.buffer.toString('base64'),
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    return null;
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;

  try {
    const parsed = JSON.parse(rawText) as {
      visibilityScorePct?: number | null;
      brandSentimentScore?: number | null;
      brandMentions?: number | null;
      pagesCited?: number | null;
      shareOfVoice?: Array<{ hotelName: string; mentions?: number; sovPct?: number; isClient?: boolean }>;
      top10CitedDomains?: Array<{ domain: string; citations: number }>;
      topicScores?: Array<{ topic: string; visibilityPct: number }>;
    };

    const sovEntries = Array.isArray(parsed.shareOfVoice)
      ? normalizeShareOfVoice(
          parsed.shareOfVoice.map((s) => ({
            hotelName: s.hotelName,
            mentions: s.mentions ?? s.sovPct ?? 0,
            isClient: Boolean(s.isClient),
          }))
        )
      : [];

    return {
      propertyName,
      visibilityScorePct:
        typeof parsed.visibilityScorePct === 'number' ? parsed.visibilityScorePct : 0,
      brandSentimentScore:
        typeof parsed.brandSentimentScore === 'number' ? parsed.brandSentimentScore : null,
      brandMentions: typeof parsed.brandMentions === 'number' ? parsed.brandMentions : 0,
      pagesCited: typeof parsed.pagesCited === 'number' ? parsed.pagesCited : 0,
      shareOfVoice: sovEntries,
      top10CitedDomains: Array.isArray(parsed.top10CitedDomains)
        ? parsed.top10CitedDomains.slice(0, 10)
        : [],
      topicScores: Array.isArray(parsed.topicScores) ? parsed.topicScores : [],
      platformBreakdown: [],
    };
  } catch {
    return null;
  }
}
