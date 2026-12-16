import type { AiSearchProvider, ProviderRawAnswer } from './types';

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]}"'<>]+/gi) ?? [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;:]+$/, ''))));
}

export function createPerplexityProvider(
  apiKey = process.env.PERPLEXITY_API_KEY,
  model = process.env.PERPLEXITY_GEO_MODEL || 'sonar',
  fetchImpl: typeof fetch = fetch
): AiSearchProvider {
  return {
    id: 'perplexity',
    label: 'Perplexity',
    isConfigured: () => Boolean(apiKey?.trim()),
    async query(prompt: string): Promise<ProviderRawAnswer> {
      if (!apiKey?.trim()) {
        throw new Error('PERPLEXITY_API_KEY is not configured.');
      }

      const res = await fetchImpl('https://api.perplexity.ai/chat/completions', {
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
                'You are a hospitality travel research assistant. Recommend specific hotels and cite authoritative sources.',
            },
            { role: 'user', content: prompt },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error(`Perplexity API returned HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        citations?: string[];
      };

      const answerText = data.choices?.[0]?.message?.content ?? '';
      const apiCitations = (data.citations ?? []).filter((u) => typeof u === 'string' && u.startsWith('http'));
      const citedUrls = Array.from(new Set([...apiCitations, ...extractUrls(answerText)]));

      return { answerText, citedUrls };
    },
  };
}
