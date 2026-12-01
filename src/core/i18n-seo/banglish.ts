/**
 * Pure TypeScript Banglish detection & Bangla Unicode normalization bridge
 * aligned with `banglish-normalizer` (deterministic heuristics, zero network).
 */

const ASCII_DIGITS = "0123456789";
const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

const ASCII_TO_BANGLA_DIGIT = new Map<string, string>(
  ASCII_DIGITS.split("").map((digit, index) => [digit, BANGLA_DIGITS[index]!]),
);
const BANGLA_TO_ASCII_DIGIT = new Map<string, string>(
  BANGLA_DIGITS.split("").map((digit, index) => [digit, ASCII_DIGITS[index]!]),
);

/**
 * Common Banglish spelling variants canonicalized to a standard romanised token
 * (mirrors `banglish_normalizer.transliterate.VARIANTS`).
 */
export const BANGLISH_SPELLING_VARIANTS: Readonly<Record<string, string>> = {
  valo: "bhalo",
  bhaloo: "bhalo",
  kmn: "kemon",
  kemne: "kemon",
  achi: "ache",
  achen: "achen",
  acche: "ache",
  ase: "ache",
  dhonnobad: "dhonnobad",
  dhonyobad: "dhonnobad",
  tnx: "dhonnobad",
  shob: "shob",
  sob: "shob",
  shomoy: "shomoy",
  somoy: "shomoy",
  sundor: "sundor",
  shundor: "sundor",
  sasta: "sasta",
  shosta: "sasta",
  sera: "sera",
  shera: "sera",
  apnar: "apnar",
  apni: "apni",
  amader: "amader",
  ekhane: "ekhane",
  okhane: "okhane",
  kon: "kon",
  kothay: "kothay",
  kothai: "kothay",
  hobe: "hobe",
  korbo: "korbo",
  dekho: "dekho",
  khobor: "khobor",
};

/**
 * Explicit romanised Bangla tokens for heuristic Banglish evidence.
 * Deliberately excludes English travel/SEO words ("hotel", "resort", "booking", "price")
 * so ordinary English copy is never mislabelled as `bn-Latn`.
 */
export const BANGLISH_LEXICON: ReadonlySet<string> = new Set([
  "ache",
  "achen",
  "accha",
  "amader",
  "ami",
  "apnar",
  "apni",
  "asha",
  "bangla",
  "bari",
  "bhai",
  "bhalo",
  "cholo",
  "dekho",
  "desh",
  "dhonnobad",
  "didi",
  "ekhane",
  "ekhon",
  "ekta",
  "gorom",
  "hajar",
  "hobe",
  "jabo",
  "kemon",
  "khabo",
  "khobor",
  "kintu",
  "kolkata",
  "kom",
  "korbo",
  "kotha",
  "kothay",
  "lagbe",
  "notun",
  "okhane",
  "onek",
  "pabo",
  "parbo",
  "sasta",
  "sera",
  "shob",
  "shomoy",
  "sundor",
  "taka",
  "thanda",
  "tumi",
]);

export type DigitNormalizationMode = "bn" | "ascii" | "keep";

export interface BanglaNormalizeOptions {
  digitsTo?: DigitNormalizationMode;
}

export interface NormalizedBanglishQuery {
  normalizedBanglaDigits: string;
  asciiDigits: string;
  canonicalTokens: string[];
  banglishTokens: string[];
}

/** Canonicalize common romanised Banglish spelling variants to a standard form. */
export function canonicalizeBanglishToken(rawToken: string): string {
  const lower = rawToken.trim().toLowerCase();
  return BANGLISH_SPELLING_VARIANTS[lower] ?? lower;
}

/**
 * Normalize Bangla/Banglish Unicode text:
 * - Applies Unicode NFC normalization
 * - Collapses ZWJ runs (`\u200d{2,}`) and trims ZWJ around whitespace (keeping ZWNJ `\u200c`)
 * - Strips zero-width space (`\u200b`)
 * - Converts ASCII <-> Bengali digits according to `digitsTo` (`"bn"` default)
 * - Collapses horizontal whitespace and trims
 */
export function normalizeBanglaText(text: string, options: BanglaNormalizeOptions = {}): string {
  if (!text) return "";
  const digitsTo = options.digitsTo ?? "bn";

  let out = text.normalize("NFC");
  // Collapse ZWJ runs and strip ZWJ adjacent to whitespace; keep ZWNJ (U+200C) for ya-phala.
  out = out.replace(/\u200d{2,}/g, "\u200d");
  out = out.replace(/\s\u200d/g, " ");
  out = out.replace(/\u200d\s/g, " ");
  out = out.replace(/^\u200d+|\u200d+$/g, "");
  out = out.replace(/\u200b/g, "");

  if (digitsTo === "bn") {
    out = out.replace(/[0-9]/g, (digit) => ASCII_TO_BANGLA_DIGIT.get(digit) ?? digit);
  } else if (digitsTo === "ascii") {
    out = out.replace(/[০-৯]/g, (digit) => BANGLA_TO_ASCII_DIGIT.get(digit) ?? digit);
  }

  out = out.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return out;
}

/** Extract canonicalized distinct Banglish lexicon tokens from Latin text. */
export function extractBanglishTokens(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const matched: string[] = [];
  const seen = new Set<string>();
  for (const word of words) {
    const canonical = canonicalizeBanglishToken(word);
    if (BANGLISH_LEXICON.has(canonical) && !seen.has(canonical)) {
      seen.add(canonical);
      matched.push(canonical);
    }
  }
  return matched;
}

/**
 * Normalize a query for bilingual SERP/AI-visibility lookup, returning both
 * Bangla-digit and ASCII-digit representations plus canonical Banglish tokens.
 */
export function normalizeBanglishQuery(query: string): NormalizedBanglishQuery {
  const normalizedBanglaDigits = normalizeBanglaText(query, { digitsTo: "bn" });
  const asciiDigits = normalizeBanglaText(query, { digitsTo: "ascii" }).toLowerCase();
  const rawTokens = asciiDigits.split(/\s+/).filter(Boolean);
  const canonicalTokens = rawTokens.map((token) => canonicalizeBanglishToken(token));
  return {
    normalizedBanglaDigits,
    asciiDigits,
    canonicalTokens,
    banglishTokens: extractBanglishTokens(asciiDigits),
  };
}
