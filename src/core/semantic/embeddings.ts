export interface PageVectorDoc {
  url: string;
  title: string;
  text: string;
}

export interface InternalLinkOpportunity {
  sourceUrl: string;
  targetUrl: string;
  targetTitle: string;
  similarityScore: number;
  method: "ollama-nomic" | "deterministic-tfidf";
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i]!;
    const vb = b[i]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Number((dot / denom).toFixed(4));
}

export function computeDeterministicTfVector(text: string, vocab: string[]): number[] {
  const tokens = tokenize(text);
  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);
  return vocab.map((term) => counts.get(term) ?? 0);
}

export async function embedWithOllamaOrFallback(
  text: string,
  vocab: string[]
): Promise<{ vector: number[]; method: "ollama-nomic" | "deterministic-tfidf" }> {
  const ollamaUrl = process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434";
  try {
    const res = await fetch(`${ollamaUrl.replace(/\/+$/, "")}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "nomic-embed-text", prompt: text.slice(0, 1500) }),
      signal: AbortSignal.timeout(1200),
    });
    if (res.ok) {
      const json = (await res.json()) as { embedding?: number[] };
      if (Array.isArray(json.embedding) && json.embedding.length > 0) {
        return { vector: json.embedding, method: "ollama-nomic" };
      }
    }
  } catch {
    // Fall back to deterministic TF-IDF vector
  }
  return { vector: computeDeterministicTfVector(text, vocab), method: "deterministic-tfidf" };
}

export async function recommendSemanticInternalLinks(
  pages: PageVectorDoc[],
  minScore = 0.2
): Promise<InternalLinkOpportunity[]> {
  if (pages.length < 2) return [];
  const vocabSet = new Set<string>();
  for (const p of pages) {
    for (const tok of tokenize(`${p.title} ${p.text}`)) vocabSet.add(tok);
  }
  const vocab = Array.from(vocabSet).slice(0, 500);

  const embedded = await Promise.all(
    pages.map(async (p) => {
      const res = await embedWithOllamaOrFallback(`${p.title} ${p.text}`, vocab);
      return { page: p, vector: res.vector, method: res.method };
    })
  );

  const opportunities: InternalLinkOpportunity[] = [];
  for (let i = 0; i < embedded.length; i++) {
    for (let j = 0; j < embedded.length; j++) {
      if (i === j) continue;
      const sim = cosineSimilarity(embedded[i]!.vector, embedded[j]!.vector);
      if (sim >= minScore) {
        opportunities.push({
          sourceUrl: embedded[i]!.page.url,
          targetUrl: embedded[j]!.page.url,
          targetTitle: embedded[j]!.page.title,
          similarityScore: sim,
          method: embedded[i]!.method,
        });
      }
    }
  }

  return opportunities.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 25);
}
