import { classifyText } from "@/lib/engine/bucket";
import { normalizeKeyword, tokenize } from "@/lib/engine/normalize";
import type { KeywordRow } from "./schemas";

export const MAX_DISCOVERY_PAGES = 25;
export const MAX_DISCOVERY_CANDIDATES = 100;

/** Structured fields extracted from a crawled page. No model or third-party API. */
export interface DiscoveryPage {
  url: string;
  title?: string | null;
  headings?: string[];
  anchors?: string[];
  jsonLdNames?: string[];
  amenityFeatures?: string[];
  locationEntities?: string[];
  bodyText?: string;
}

export interface ScoredDiscoveryCandidate {
  row: KeywordRow;
  score: number;
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "can", "do", "does", "for", "from",
  "get", "has", "have", "here", "how", "in", "into", "is", "it", "its", "of", "on", "or", "our", "so",
  "that", "the", "their", "this", "to", "up", "was", "we", "what", "when", "where", "which", "who",
  "will", "with", "you", "your", "www", "http", "https", "com", "html", "more", "read", "click",
]);

const HOSPITALITY_TERMS = new Set([
  "hotel", "hotels", "resort", "resorts", "inn", "motel", "lodge", "lodging", "room", "rooms", "suite",
  "suites", "accommodation", "accommodations", "stay", "stays", "beachfront", "oceanfront", "pool",
  "rooftop", "bar", "bars", "restaurant", "restaurants", "dining", "wedding", "weddings", "meeting",
  "meetings", "event", "events", "spa", "gym", "pet", "pets", "dog", "dogs", "family", "luxury",
  "boutique", "vacation", "rental", "rentals", "getaway", "weekend", "breakfast", "brunch", "parking",
  "amenities", "amenity", "check", "book", "booking", "rates", "deals",
]);

const FIELD_WEIGHTS = {
  title: 2.5,
  heading: 2,
  anchor: 1.5,
  jsonLdName: 1.6,
  amenityFeature: 1.5,
  location: 1.8,
  body: 0.25,
} as const;

const NGRAM_BOOST = [1, 1.35, 1.6];

function fieldsOf(page: DiscoveryPage): Array<{ weight: number; texts: string[] }> {
  return [
    { weight: FIELD_WEIGHTS.title, texts: page.title ? [page.title] : [] },
    { weight: FIELD_WEIGHTS.heading, texts: page.headings ?? [] },
    { weight: FIELD_WEIGHTS.anchor, texts: page.anchors ?? [] },
    { weight: FIELD_WEIGHTS.jsonLdName, texts: page.jsonLdNames ?? [] },
    { weight: FIELD_WEIGHTS.amenityFeature, texts: page.amenityFeatures ?? [] },
    { weight: FIELD_WEIGHTS.location, texts: page.locationEntities ?? [] },
    { weight: FIELD_WEIGHTS.body, texts: page.bodyText ? [page.bodyText.slice(0, 20_000)] : [] },
  ];
}

function tokensFor(text: string): string[] {
  return tokenize(text).filter((token) => !STOP_WORDS.has(token) && token.length > 1);
}

function ngrams(tokens: string[]): string[] {
  const phrases: string[] = [];
  for (let size = 1; size <= 3; size++) {
    for (let i = 0; i <= tokens.length - size; i++) {
      const phraseTokens = tokens.slice(i, i + size);
      const phrase = phraseTokens.join(" ");
      if (!isHospitalityCandidate(phraseTokens, phrase)) continue;
      phrases.push(phrase);
    }
  }
  return phrases;
}

function isHospitalityCandidate(tokens: string[], phrase: string): boolean {
  if (phrase.length > 80) return false;
  if (tokens.some((token) => HOSPITALITY_TERMS.has(token))) return true;
  return Boolean(classifyText(phrase));
}

/** Deterministic intent label based only on the phrase itself. */
export function discoverIntent(keyword: string): string {
  const text = normalizeKeyword(keyword);
  if (/\b(book|booking|reserve|reservation|rates?|deals?|discount|cheap|offer|packages?|promo)\b/.test(text)) {
    return "booking";
  }
  if (/\b(near|nearby|closest|walking distance|things to do|attractions?|directions|map)\b/.test(text)) {
    return "local";
  }
  if (/\b(wedding|meetings?|events?|banquet|conference|reception)\b/.test(text)) return "event";
  if (/\b(pool|spa|gym|bar|restaurant|dining|pet|dog|beachfront|oceanfront|parking|amenities)\b/.test(text)) {
    return "amenity";
  }
  if (/\b(hotel|resort|inn|motel|lodge|rooms?|suites?|stay|accommodations?)\b/.test(text)) return "stay";
  return "informational";
}

function pagePath(url: string): string | null {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return null;
  }
}

/**
 * Pure, deterministic TF-IDF/n-gram discovery. Title/heading/anchor/JSON-LD
 * fields are weighted above body copy; volume and KD are always null.
 */
export function scoreDiscoveryPages(
  pages: DiscoveryPage[],
  options: { maxPages?: number; limit?: number } = {},
): ScoredDiscoveryCandidate[] {
  const selected = pages.slice(0, Math.min(options.maxPages ?? MAX_DISCOVERY_PAGES, MAX_DISCOVERY_PAGES));
  if (selected.length === 0) return [];

  const weighted = new Map<string, number>();
  const documentPhrases: Array<Set<string>> = [];

  for (const page of selected) {
    const pagePhrases = new Set<string>();
    for (const field of fieldsOf(page)) {
      for (const text of field.texts) {
        const tokens = tokensFor(text);
        for (const phrase of ngrams(tokens)) {
          const size = phrase.split(" ").length;
          weighted.set(phrase, (weighted.get(phrase) ?? 0) + field.weight * (NGRAM_BOOST[size - 1] ?? 1));
          pagePhrases.add(phrase);
        }
      }
    }
    documentPhrases.push(pagePhrases);
  }

  const candidates: ScoredDiscoveryCandidate[] = [];
  for (const [phrase, tfWeight] of weighted.entries()) {
    const documentFrequency = documentPhrases.reduce((count, set) => count + (set.has(phrase) ? 1 : 0), 0);
    const idf = Math.log(1 + selected.length / (1 + documentFrequency));
    const multiPageBoost = 1 + 0.12 * Math.max(0, documentFrequency - 1);
    const bucket = classifyText(phrase);
    const intentBoost = bucket ? 1.15 : 1;
    const score = Number((tfWeight * idf * multiPageBoost * intentBoost).toFixed(3));
    if (!Number.isFinite(score) || score <= 0) continue;

    const evidence = selected.filter((_, index) => documentPhrases[index]?.has(phrase)).slice(0, 3);
    const row: KeywordRow = {
      id: `discovered:${normalizeKeyword(phrase)}`,
      keyword: phrase,
      volume: null,
      kd: null,
      bucketId: bucket?.id ?? "unassigned",
      bucketName: bucket?.name ?? "Unassigned",
      bucketSource: bucket ? "keyword" : "fallback",
      intent: discoverIntent(phrase),
      position: null,
      provenance: "discovered",
      sourceFiles: evidence.map((page) => page.url),
      pagePath: evidence[0] ? pagePath(evidence[0].url) : null,
      rationale: null,
      placement: null,
      evidence: evidence.map((page) => page.url),
      score,
    };
    candidates.push({ row, score });
  }

  candidates.sort((a, b) => b.score - a.score || a.row.keyword.localeCompare(b.row.keyword));
  return candidates.slice(0, Math.max(1, options.limit ?? MAX_DISCOVERY_CANDIDATES));
}

/** Convenience wrapper for callers that only need rows. */
export function discoverKeywords(
  pages: DiscoveryPage[],
  options: { maxPages?: number; limit?: number } = {},
): KeywordRow[] {
  return scoreDiscoveryPages(pages, options).map((candidate) => candidate.row);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}

function tagTexts(html: string, pattern: RegExp): string[] {
  return [...html.matchAll(pattern)]
    .map((match) => stripTags(match[1] ?? "").slice(0, 200))
    .filter(Boolean);
}

function collectJsonLd(node: unknown, names: string[], amenities: string[], locations: string[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLd(item, names, amenities, locations);
    return;
  }
  const record = node as Record<string, unknown>;
  if (typeof record.name === "string") {
    const name = stripTags(record.name).slice(0, 200);
    if (name) {
      names.push(name);
      if (/place|city|administrativearea|touristattraction/i.test(String(record["@type"] ?? ""))) {
        locations.push(name);
      }
    }
  }
  if (Array.isArray(record.amenityFeature)) {
    for (const feature of record.amenityFeature) {
      if (feature && typeof feature === "object" && typeof (feature as { name?: unknown }).name === "string") {
        const amenity = stripTags((feature as { name: string }).name).slice(0, 200);
        if (amenity) amenities.push(amenity);
      }
    }
  }
  if (typeof record.addressLocality === "string") locations.push(stripTags(record.addressLocality).slice(0, 200));
  if (typeof record.addressRegion === "string") locations.push(stripTags(record.addressRegion).slice(0, 200));
  if (record.location && typeof record.location === "object") {
    const locationName = (record.location as { name?: unknown }).name;
    if (typeof locationName === "string") locations.push(stripTags(locationName).slice(0, 200));
  }
  for (const value of Object.values(record)) collectJsonLd(value, names, amenities, locations);
}

/** Extracts the fields used by the deterministic discovery engine from raw HTML. */
export function extractPageFields(url: string, html: string): DiscoveryPage {
  const title = stripTags(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200) || null;
  const headings = tagTexts(html, /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi);
  const anchors = tagTexts(html, /<a\b[^>]*>([\s\S]*?)<\/a>/gi).filter((text) => text.length <= 120);

  const names: string[] = [];
  const amenities: string[] = [];
  const locations: string[] = [];
  for (const match of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      collectJsonLd(JSON.parse(match[1] ?? ""), names, amenities, locations);
    } catch {
      // Ignore malformed JSON-LD; never invent data from it.
    }
  }

  const body = stripTags(
    html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " "),
  ).slice(0, 20_000);

  return {
    url,
    title,
    headings,
    anchors,
    jsonLdNames: [...new Set(names)].slice(0, 40),
    amenityFeatures: [...new Set(amenities)].slice(0, 40),
    locationEntities: [...new Set(locations)].slice(0, 40),
    bodyText: body,
  };
}
