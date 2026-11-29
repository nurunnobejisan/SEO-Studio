/**
 * Language detection for multilingual SEO (WS2, PR 2a).
 *
 * Pure functions only. Classification combines:
 *   1. declared signals — <html lang>, Content-Language, hreflang alternates;
 *   2. script analysis — Bengali block U+0980–U+09FF vs Latin letters;
 *   3. a Banglish heuristic — curated romanized-Bengali evidence tokens.
 *
 * Declared signals win when well-formed; heuristics only fill the gap and
 * always surface their evidence so an operator can audit the call.
 */

import type { ContentScript, DetectedLanguage, HreflangAlternate } from "./types.ts";

const BENGALI_RE = /[\u0980-\u09FF]/g;
const LATIN_LETTER_RE = /[A-Za-z]/g;

/**
 * Romanized Bengali tokens that are unambiguous — common English loanwords
 * ("hotel", "room") are deliberately excluded so an English page with hotel
 * vocabulary cannot be misread as Banglish.
 */
const BANGLISH_TOKENS = [
  "ami", "tumi", "apni", "kemon", "achen", "ache", "chilo", "bhalo", "kharap",
  "derun", "shundor", "koto", "dam", "thakbe", "lagbe", "jabe", "asbe",
  "korbe", "hobe", "chalo", "dekhi", "bhai", "dada", "kaka", "bhabi",
  "ranna", "khabar", "jol", "shara", "sokal", "bikal", "bhor", "raat",
  "ghum", "basha", "chori", "vromon", "nijer", "shohore", "samne",
] as const;

function countMatches(text: string, re: RegExp): number {
  return (text.match(re) ?? []).length;
}

export function classifyScript(text: string): { script: ContentScript; bengaliRatio: number } {
  const bengali = countMatches(text, BENGALI_RE);
  const latin = countMatches(text, LATIN_LETTER_RE);
  const total = bengali + latin;
  if (total === 0) {
    return { script: "latin", bengaliRatio: 0 };
  }
  const bengaliRatio = bengali / total;
  // Both scripts present in substantial proportion → mixed; a stray Latin
  // acronym inside Bengali text (or vice versa) does not make it mixed.
  if (bengaliRatio > 0.15 && bengaliRatio < 0.85) {
    return { script: "mixed", bengaliRatio };
  }
  return { script: bengaliRatio >= 0.85 ? "bengali" : "latin", bengaliRatio };
}

/** True when the text uses enough curated romanized-Bengali tokens. */
export function findBanglishEvidence(text: string): string[] {
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const wordCounts = new Map<string, number>();
  for (const word of words) {
    wordCounts.set(word, (wordCounts.get(word) ?? 0) + 1);
  }
  const found = BANGLISH_TOKENS.filter((token) => (wordCounts.get(token) ?? 0) > 0);
  // Require at least two distinct evidence tokens — a single token is far too
  // easy to hit by accident.
  return found.length >= 2 ? found : [];
}

/** Well-formed BCP-47-ish tag check used for declared language signals. */
export function isValidLanguageTag(tag: string): boolean {
  if (!tag || tag.toLowerCase() === "x-default") return false;
  return /^[a-zA-Z]{2,3}(-[A-Za-z]{4})?(-([A-Z]{2}|\d{3}))?(-[a-zA-Z0-9]{1,8})*$/.test(tag.trim());
}

export interface DetectLanguageInput {
  text: string;
  htmlLang?: string | null;
  contentLanguage?: string | null;
  hreflangAlternates?: HreflangAlternate[] | null;
}

/**
 * Precedence: <html lang> → Content-Language → self-referencing hreflang
 * entry → script/token analysis. A declared but malformed tag is recorded as
 * evidence and ignored rather than trusted.
 */
export function detectLanguage(input: DetectLanguageInput): DetectedLanguage {
  const evidence: string[] = [];
  const { script, bengaliRatio } = classifyScript(input.text);

  const banglishTokens = script === "latin" ? findBanglishEvidence(input.text) : [];

  const declared = [input.htmlLang, input.contentLanguage]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .find((value) => value.length > 0);

  if (declared !== undefined && declared !== "") {
    evidence.push(`declared language "${declared}"`);
    if (!isValidLanguageTag(declared)) {
      evidence.push(`declared tag "${declared}" is not a valid BCP-47 tag — ignored`);
    }
  }

  if (input.hreflangAlternates?.length) {
    const langs = input.hreflangAlternates.map((a) => a.lang).filter((l) => l.toLowerCase() !== "x-default");
    if (langs.length > 0) {
      evidence.push(`hreflang cluster: ${[...new Set(langs)].join(", ")}`);
    }
  }

  if (script === "bengali") {
    evidence.push(`${Math.round(bengaliRatio * 100)}% Bengali-script characters (U+0980–U+09FF)`);
  } else if (script === "mixed") {
    evidence.push(`${Math.round(bengaliRatio * 100)}% Bengali-script characters, mixed with Latin`);
  } else if (banglishTokens.length > 0) {
    evidence.push(`romanized-Bengali evidence tokens: ${banglishTokens.slice(0, 6).join(", ")}`);
  }

  // Resolve the tag.
  let language: string;
  let confidence: number;

  if (declared !== undefined && declared !== "" && isValidLanguageTag(declared)) {
    language = declared;
    confidence = 0.9;
  } else if (script === "bengali") {
    language = "bn";
    confidence = Math.min(0.85, 0.5 + bengaliRatio * 0.4);
  } else if (script === "mixed") {
    language = "bn";
    confidence = 0.6;
  } else if (banglishTokens.length > 0) {
    language = "bn-Latn";
    confidence = Math.min(0.8, 0.45 + banglishTokens.length * 0.05);
  } else {
    language = "en";
    confidence = 0.5;
  }

  // A well-formed declared tag that disagrees with strong script evidence is
  // still kept (declared wins) but the confidence is dented.
  const declaredIsBengali = /^bn\b/i.test(declared ?? "");
  if (declared !== undefined && declared !== "" && isValidLanguageTag(declared)) {
    if ((script === "bengali" || script === "mixed") && !declaredIsBengali) {
      confidence = Math.min(confidence, 0.55);
      evidence.push(`declared tag disagrees with script analysis`);
    }
    if (script === "latin" && banglishTokens.length === 0 && declaredIsBengali) {
      confidence = Math.min(confidence, 0.55);
      evidence.push(`declared tag disagrees with script analysis`);
    }
  }

  return { language, script, confidence: Number(confidence.toFixed(2)), evidence };
}
