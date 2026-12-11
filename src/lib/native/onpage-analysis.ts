/**
 * Zero-key, pure-code on-page analysis.
 *
 * Everything here operates on already-fetched HTML / parsed page fields with
 * deterministic string algorithms — no network, no API keys, no LLM. Outputs
 * are labelled honestly by callers as live-measured on-page/crawl signals;
 * nothing here estimates search volume, rankings, or third-party metrics.
 */

export interface PageHeadings {
  level: number;
  text: string;
}

export interface PageFieldsForAnalysis {
  title: string | null;
  metaDescription: string | null;
  headings: PageHeadings[];
  wordCount: number;
  internalLinks: string[];
  externalLinks: string[];
  jsonLd: string[];
  plainText: string;
  language: string | null;
}

export interface TopTerm {
  term: string;
  count: number;
}

export interface OnPageAnalysis {
  title: string | null;
  metaDescription: string | null;
  language: string | null;
  headings: PageHeadings[];
  wordCount: number;
  internalLinkCount: number;
  externalLinkCount: number;
  internalLinksSample: string[];
  externalHosts: Array<{ host: string; count: number }>;
  schemaTypes: string[];
  phones: string[];
  emails: string[];
  hasStreetAddress: boolean;
  hasGeo: boolean;
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "can", "do", "does",
  "for", "from", "get", "has", "have", "here", "how", "in", "into", "is", "it", "its",
  "of", "on", "or", "our", "so", "that", "the", "their", "this", "to", "up", "was", "we",
  "what", "when", "where", "which", "who", "will", "with", "you", "your", "www", "http",
  "https", "com", "html", "more", "read", "click",
]);

/**
 * Unicode-aware content tokens (Latin, Bengali, and other scripts).
 * `\p{M}` (combining marks) keeps Bengali vowel signs, virama conjuncts and
 * accents attached to their base letters instead of splitting words apart.
 */
export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{M}\p{N}\u200C\u200D]+(?:['’][\p{L}\p{M}]+)?/gu) ?? [];
  return matches
    .map((token) => token.replace(/[\u200C\u200D]+/g, ""))
    .filter((token) => [...token].length >= 2 && !STOP_WORDS.has(token));
}

/** Deterministic unigram + bigram frequency ranking over page text. */
export function topTerms(text: string, limit = 20): TopTerm[] {
  const tokens = tokenize(text);
  const counts = new Map<string, number>();
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    counts.set(token, (counts.get(token) ?? 0) + 1);
    const next = tokens[i + 1];
    if (next) {
      const bigram = `${token} ${next}`;
      counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count || Number(a.term.includes(" ")) - Number(b.term.includes(" ")) || a.term.localeCompare(b.term))
    .slice(0, limit);
}

function collectSchemaTypes(node: unknown, into: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, into);
    return;
  }
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const type = record["@type"];
  if (typeof type === "string") into.add(type);
  if (Array.isArray(type)) {
    for (const entry of type) if (typeof entry === "string") into.add(entry);
  }
  for (const value of Object.values(record)) collectSchemaTypes(value, into);
}

export function schemaTypesFromJsonLd(jsonLd: string[]): string[] {
  const types = new Set<string>();
  for (const block of jsonLd) {
    try {
      collectSchemaTypes(JSON.parse(block) as unknown, types);
    } catch {
      // Malformed JSON-LD is an audit finding, not a crash.
    }
  }
  return [...types].sort();
}

function hostOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function analyzeOnPage(
  page: PageFieldsForAnalysis,
  html: string,
): OnPageAnalysis {
  const externalHostCounts = new Map<string, number>();
  for (const link of page.externalLinks) {
    const host = hostOf(link);
    if (host) externalHostCounts.set(host, (externalHostCounts.get(host) ?? 0) + 1);
  }

  const phones = [
    ...new Set(
      [...html.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)].map((m) => (m[1] ?? "").trim()).filter(Boolean),
    ),
  ].slice(0, 10);
  const emails = [
    ...new Set(
      [...html.matchAll(/href\s*=\s*["']mailto:([^"'?]+)["']/gi)].map((m) => (m[1] ?? "").trim()).filter(Boolean),
    ),
  ].slice(0, 10);

  const schemaText = page.jsonLd.join("\n");
  return {
    title: page.title,
    metaDescription: page.metaDescription,
    language: page.language,
    headings: page.headings.slice(0, 40),
    wordCount: page.wordCount,
    internalLinkCount: page.internalLinks.length,
    externalLinkCount: page.externalLinks.length,
    internalLinksSample: page.internalLinks.slice(0, 50),
    externalHosts: [...externalHostCounts.entries()]
      .map(([host, count]) => ({ host, count }))
      .sort((a, b) => b.count - a.count || a.host.localeCompare(b.host))
      .slice(0, 50),
    schemaTypes: schemaTypesFromJsonLd(page.jsonLd),
    phones,
    emails,
    hasStreetAddress: /itemprop\s*=\s*["']streetAddress["']/i.test(html) || /"streetAddress"\s*:/.test(schemaText),
    hasGeo: /itemprop\s*=\s*["']geo["']/i.test(html) || /"geo"\s*:/.test(schemaText),
  };
}

export function withTopTerms(analysis: OnPageAnalysis, plainText: string): OnPageAnalysis & { topTerms: TopTerm[] } {
  return { ...analysis, topTerms: topTerms(plainText) };
}

export interface PromptCoverage {
  score: number;
  termCoverage: number;
  matchedTerms: string[];
  missingTerms: string[];
  headingMatches: string[];
  hasFaqSchema: boolean;
  hasQuestionHeadings: boolean;
  recommendations: string[];
  brandMentioned: boolean;
  domainCited: boolean;
}

/**
 * Deterministic prompt-vs-page coverage. This measures on-page evidence for a
 * customer-style prompt; it does not query any LLM or search engine.
 */
export function scorePromptCoverage(
  prompt: string,
  page: PageFieldsForAnalysis & { schemaTypes?: string[] },
  opts: { brandName?: string; domain?: string; pageUrl?: string } = {},
): PromptCoverage {
  const promptTerms = [...new Set(tokenize(prompt))];
  const haystack = `${page.title ?? ""}\n${page.headings.map((h) => h.text).join("\n")}\n${page.plainText}`.toLowerCase();
  const matchedTerms = promptTerms.filter((term) => haystack.includes(term));
  const missingTerms = promptTerms.filter((term) => !matchedTerms.includes(term));
  const termCoverage = promptTerms.length ? matchedTerms.length / promptTerms.length : 0;

  const headingMatches = page.headings
    .filter((heading) => {
      const headingTokens = new Set(tokenize(heading.text));
      const overlap = promptTerms.filter((term) => headingTokens.has(term));
      return promptTerms.length > 0 && overlap.length / promptTerms.length >= 0.5;
    })
    .map((heading) => heading.text);

  const schemaTypes = page.schemaTypes ?? schemaTypesFromJsonLd(page.jsonLd);
  const hasFaqSchema = schemaTypes.includes("FAQPage");
  const hasQuestionHeadings = page.headings.some((heading) => heading.text.trim().endsWith("?"));

  const headingScore = headingMatches.length ? 1 : page.headings.some((h) => promptTerms.some((t) => h.text.toLowerCase().includes(t))) ? 0.5 : 0;
  const structureBonus = (hasFaqSchema ? 0.5 : 0) + (hasQuestionHeadings ? 0.5 : 0);
  const score = Math.max(0, Math.min(100, Math.round(termCoverage * 60 + headingScore * 25 + structureBonus * 15)));

  const recommendations: string[] = [];
  if (missingTerms.length) recommendations.push(`Add a dedicated section answering the missing terms: ${missingTerms.slice(0, 6).join(", ")}.`);
  if (!headingMatches.length) recommendations.push("Mirror the prompt wording in an H2/H3 heading so the section intent is explicit.");
  if (!hasFaqSchema) recommendations.push("Add FAQPage JSON-LD for the exact questions customers ask on this topic.");
  if (!hasQuestionHeadings) recommendations.push("Phrase at least one heading as the customer question itself.");
  if (page.wordCount < 300) recommendations.push("Page is thin (<300 words); expand with first-hand detail before expecting visibility.");

  const domain = (opts.domain ?? "").toLowerCase().replace(/^www\./, "");
  const pageHost = opts.pageUrl ? hostOf(opts.pageUrl) : "";
  const brand = (opts.brandName ?? "").toLowerCase();

  return {
    score,
    termCoverage: Number(termCoverage.toFixed(2)),
    matchedTerms,
    missingTerms,
    headingMatches,
    hasFaqSchema,
    hasQuestionHeadings,
    recommendations,
    brandMentioned: Boolean(brand && haystack.includes(brand)),
    domainCited: Boolean(domain && (pageHost === domain || pageHost.endsWith(`.${domain}`))),
  };
}

/** Deterministic prompt templates from a topic plus optional page entities. */
export function buildPromptSuggestions(topic: string, entities: string[] = []): string[] {
  const cleanTopic = topic.trim().replace(/\s+/g, " ");
  if (!cleanTopic) return [];
  const cleanEntities = [...new Set(entities.map((e) => e.trim()).filter(Boolean))].slice(0, 3);
  const suggestions = [
    `What are the best ${cleanTopic} options?`,
    `How to choose ${cleanTopic} — complete guide`,
    `${cleanTopic} for beginners: where to start`,
    `${cleanTopic} vs alternatives: which is right for you?`,
    `Top ${cleanTopic} mistakes to avoid`,
    ...cleanEntities.map((entity) => `${entity} ${cleanTopic}: prices, features and reviews`),
  ];
  return [...new Set(suggestions)].slice(0, 8);
}

/** Extract the declared document language from raw HTML when the parser has none. */
export function languageFromHtml(html: string): string | null {
  const match = html.match(/<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i);
  return match?.[1]?.trim() || null;
}
