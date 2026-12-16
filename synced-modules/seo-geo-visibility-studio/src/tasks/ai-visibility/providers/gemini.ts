import type { AiSearchProvider, ProviderRawAnswer } from './types';

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]}"'<>]+/gi) ?? [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;:]+$/, ''))));
}

export function createGeminiProvider(
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_GEO_MODEL || 'gemini-2.5-flash',
  fetchImpl: typeof fetch = fetch
): AiSearchProvider {
  return {
    id: 'gemini',
    label: 'Gemini',
    isConfigured: () => Boolean(apiKey?.trim()),
    async query(prompt: string): Promise<ProviderRawAnswer> {
      if (!apiKey?.trim()) {
        throw new Error('GEMINI_API_KEY is not configured.');
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${prompt}\nProvide specific hotel recommendations and include full source URLs (https://...) where applicable.`,
                },
              ],
            },
          ],
          tools: [{ google_search: {} }],
        }),
      });

      if (!res.ok) {
        throw new Error(`Gemini API returned HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
          groundingMetadata?: {
            groundingChunks?: Array<{ web?: { uri?: string } }>;
          };
        }>;
      };

      const candidate = data.candidates?.[0];
      const answerText = (candidate?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('\n')
        .trim();
      const groundingUrls = (candidate?.groundingMetadata?.groundingChunks ?? [])
        .map((c) => c.web?.uri)
        .filter((u): u is string => Boolean(u));

      const citedUrls = Array.from(new Set([...groundingUrls, ...extractUrls(answerText)]));
      return { answerText, citedUrls };
    },
  };
}
