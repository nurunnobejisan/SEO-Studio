export const READING_SPEED_WPM = 238;

export const ENGLISH_STOPWORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "am", "an", "and",
  "any", "are", "as", "at", "be", "because", "been", "before", "being", "below",
  "between", "both", "but", "by", "can", "could", "did", "do", "does", "doing",
  "down", "during", "each", "few", "for", "from", "further", "had", "has", "have",
  "having", "he", "her", "here", "hers", "herself", "him", "himself", "his", "how",
  "i", "if", "in", "into", "is", "it", "its", "itself", "just", "me", "more",
  "most", "my", "myself", "no", "nor", "not", "now", "of", "off", "on", "once",
  "only", "or", "other", "our", "ours", "ourselves", "out", "over", "own", "same",
  "she", "should", "so", "some", "such", "than", "that", "the", "their", "theirs",
  "them", "themselves", "then", "there", "these", "they", "this", "those", "through",
  "to", "too", "under", "until", "up", "very", "was", "we", "were", "what", "when",
  "where", "which", "while", "who", "whom", "why", "will", "with", "would", "you",
  "your", "yours", "yourself", "yourselves",
]);

export interface NgramEntry {
  phrase: string;
  count: number;
  densityPct: number;
}

export interface SentenceEntry {
  text: string;
  wordCount: number;
}

export interface TargetKeywordAnalysis {
  query: string;
  count: number;
  densityPct: number;
  firstOccurrenceWord: number | null;
  inFirst100Words: boolean;
  stuffingWarning: boolean;
}

export interface TextAnalysisResult {
  cleanText: string;
  words: number;
  charsWithSpaces: number;
  charsWithoutSpaces: number;
  sentences: number;
  paragraphs: number;
  readingTimeMinutes: number;
  readingTimeSeconds: number;
  readingTimeLabel: string;
  avgSentenceLength: number;
  longestSentences: SentenceEntry[];
  unigrams: NgramEntry[];
  bigrams: NgramEntry[];
  trigrams: NgramEntry[];
  targetKeywordAnalysis: TargetKeywordAnalysis | null;
}

export function stripHtmlToText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|section|article|header|footer|blockquote|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function tokenizeWords(text: string): string[] {
  if (!text.trim()) return [];

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
    const tokens: string[] = [];
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike) {
        tokens.push(part.segment);
      }
    }
    return tokens;
  }

  return text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
}

export function countCharacters(text: string): {
  withSpaces: number;
  withoutSpaces: number;
} {
  if (!text) return { withSpaces: 0, withoutSpaces: 0 };

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    let withSpaces = 0;
    let withoutSpaces = 0;
    for (const part of segmenter.segment(text)) {
      withSpaces += 1;
      if (!/^\s+$/.test(part.segment)) {
        withoutSpaces += 1;
      }
    }
    return { withSpaces, withoutSpaces };
  }

  const chars = Array.from(text);
  return {
    withSpaces: chars.length,
    withoutSpaces: chars.filter((c) => !/\s/.test(c)).length,
  };
}

function splitParagraphs(text: string): string[] {
  if (!text.trim()) return [];
  return text
    .split(/\r?\n+/)
    .map((p) => p.trim())
    .filter((p) => tokenizeWords(p).length > 0);
}

function splitSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const blocks = trimmed
    .split(/\r?\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  const sentences: string[] = [];
  for (const block of blocks) {
    const parts = block
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter((s) => tokenizeWords(s).length > 0);
    if (parts.length > 0) {
      sentences.push(...parts);
    } else if (tokenizeWords(block).length > 0) {
      sentences.push(block);
    }
  }
  return sentences;
}

function buildNgrams(
  lowerTokens: string[],
  n: 1 | 2 | 3,
  totalWords: number,
  filterStopwords: boolean,
  limit: number = 25
): NgramEntry[] {
  if (totalWords === 0 || lowerTokens.length < n) return [];

  const counts = new Map<string, number>();
  for (let i = 0; i <= lowerTokens.length - n; i += 1) {
    const slice = lowerTokens.slice(i, i + n);
    if (filterStopwords) {
      if (n === 1 && ENGLISH_STOPWORDS.has(slice[0])) continue;
      if (n > 1 && (ENGLISH_STOPWORDS.has(slice[0]) || ENGLISH_STOPWORDS.has(slice[slice.length - 1]))) {
        continue;
      }
    }
    const phrase = slice.join(" ");
    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([phrase, count]) => ({
      phrase,
      count,
      densityPct: Number(((count / totalWords) * 100).toFixed(2)),
    }))
    .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase))
    .slice(0, limit);
}

function evaluateTargetKeyword(
  lowerTokens: string[],
  targetKeyword: string
): TargetKeywordAnalysis | null {
  const query = targetKeyword.trim();
  if (!query) return null;

  const queryTokens = tokenizeWords(query).map((t) => t.toLowerCase());
  const totalWords = lowerTokens.length;
  if (queryTokens.length === 0 || totalWords === 0) {
    return {
      query,
      count: 0,
      densityPct: 0,
      firstOccurrenceWord: null,
      inFirst100Words: false,
      stuffingWarning: false,
    };
  }

  let count = 0;
  let firstOccurrenceWord: number | null = null;
  const qLen = queryTokens.length;

  for (let i = 0; i <= lowerTokens.length - qLen; i += 1) {
    let matched = true;
    for (let j = 0; j < qLen; j += 1) {
      if (lowerTokens[i + j] !== queryTokens[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      count += 1;
      if (firstOccurrenceWord === null) {
        firstOccurrenceWord = i + 1;
      }
    }
  }

  const densityPct = Number(((count / totalWords) * 100).toFixed(2));
  return {
    query,
    count,
    densityPct,
    firstOccurrenceWord,
    inFirst100Words: firstOccurrenceWord !== null && firstOccurrenceWord <= 100,
    stuffingWarning: densityPct > 3,
  };
}

function formatReadingTime(words: number): {
  minutes: number;
  seconds: number;
  label: string;
} {
  if (words <= 0) return { minutes: 0, seconds: 0, label: "0 sec" };
  const exactMinutes = words / READING_SPEED_WPM;
  const totalSeconds = Math.max(1, Math.round(exactMinutes * 60));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const label = mins === 0 ? `${secs} sec` : secs === 0 ? `${mins} min` : `${mins} min ${secs} sec`;
  return {
    minutes: Number(exactMinutes.toFixed(2)),
    seconds: totalSeconds,
    label,
  };
}

export function analyzeTextContent(
  input: string,
  options: {
    isHtml?: boolean;
    filterStopwords?: boolean;
    targetKeyword?: string;
  } = {}
): TextAnalysisResult {
  const cleanText = options.isHtml ? stripHtmlToText(input) : input.trim();
  const tokens = tokenizeWords(cleanText);
  const lowerTokens = tokens.map((t) => t.toLowerCase());
  const words = tokens.length;
  const charCounts = countCharacters(cleanText);
  const paragraphs = splitParagraphs(cleanText).length;
  const sentenceList = splitSentences(cleanText);
  const sentenceEntries: SentenceEntry[] = sentenceList.map((s) => ({
    text: s,
    wordCount: tokenizeWords(s).length,
  }));

  const sentences = sentenceEntries.length;
  const avgSentenceLength =
    sentences > 0 ? Number((words / sentences).toFixed(1)) : 0;
  const longestSentences = [...sentenceEntries]
    .sort((a, b) => b.wordCount - a.wordCount)
    .slice(0, 5);

  const filterStopwords = Boolean(options.filterStopwords);
  const reading = formatReadingTime(words);

  return {
    cleanText,
    words,
    charsWithSpaces: charCounts.withSpaces,
    charsWithoutSpaces: charCounts.withoutSpaces,
    sentences,
    paragraphs,
    readingTimeMinutes: reading.minutes,
    readingTimeSeconds: reading.seconds,
    readingTimeLabel: reading.label,
    avgSentenceLength,
    longestSentences,
    unigrams: buildNgrams(lowerTokens, 1, words, filterStopwords),
    bigrams: buildNgrams(lowerTokens, 2, words, filterStopwords),
    trigrams: buildNgrams(lowerTokens, 3, words, filterStopwords),
    targetKeywordAnalysis: evaluateTargetKeyword(lowerTokens, options.targetKeyword ?? ""),
  };
}
