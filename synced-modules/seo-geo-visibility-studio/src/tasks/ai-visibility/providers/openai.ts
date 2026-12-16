import type { AiSearchProvider, ProviderRawAnswer } from './types';

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]}"'<>]+/gi) ?? [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;:]+$/, ''))));
}

export function createOpenAiProvider(
  apiKey = process.env.OPENAI_API_KEY,
  model = process.env.OPENAI_GEO_MODEL || 'gpt-4o-mini',
  fetchImpl: typeof fetch = fetch
): AiSearchProvider {
  return {
    id: 'openai',
    label: 'ChatGPT',
    isConfigured: () => Boolean(apiKey?.trim()),
    async query(prompt: string): Promise<ProviderRawAnswer> {
      if (!apiKey?.trim()) {
        throw new Error('OPENAI_API_KEY is not configured.');
      }

      const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'You are a helpful hospitality travel assistant. Answer concisely with specific hotel recommendations and include full source URLs (https://...) where relevant.',
            },
            { role: 'user', content: prompt },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error(`OpenAI API returned HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string;
            annotations?: Array<{ url_citation?: { url?: string } }>;
          };
        }>;
      };

      const msg = data.choices?.[0]?.message;
      const answerText = msg?.content ?? '';
      const annotationUrls = (msg?.annotations ?? [])
        .map((a) => a.url_citation?.url)
        .filter((u): u is string => Boolean(u));
      const citedUrls = Array.from(new Set([...annotationUrls, ...extractUrls(answerText)]));

      return { answerText, citedUrls };
    },
  };
}
