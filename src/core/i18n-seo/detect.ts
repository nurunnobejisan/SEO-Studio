/**
 * Language and script detection for the en / bn / Banglish surface.
 *
 * Pure and deterministic. Declarations take precedence over text evidence
 * (`html lang` → HTTP/meta `Content-Language` → hreflang → text), while the
 * reported `script` is always what was actually observed. Banglish requires
 * at least two distinct, explicit romanised tokens so ordinary English copy
 * is not mislabelled. Confidence is a heuristic signal, never a measurement.
 */

import type { DetectedLanguage, DetectedScript } from "./types.ts";

const BENGALI_FIRST = 0x0980;
const BENGALI_LAST = 0x09ff;

const BANGLISH_TOKENS = new Set([
  "ache",
  "achen",
  "bhai",
  "bhalo",
  "bangla",
  "dhonnobad",
  "didi",
  "gorom",
  "jabo",
  "kemon",
  "khabo",
  "kolkata",
  "kom",
  "kotha",
  "onek",
  "thanda",
]);

export interface LanguageDetectionInput {
  /** Visible copy (title + body text); used only when no declaration is valid. */
  text?: string | null;
  title?: string | null;
  /** `<html lang>` — highest precedence. */
  htmlLang?: string | null;
  /** HTTP `Content-Language` header or `<meta http-equiv="Content-Language">`. */
  contentLanguage?: string | null;
  /** Declared alternates; a valid non-`x-default` tag is the last declaration. */
  hreflangAlternates?: ReadonlyArray<{ lang: string; href: string }>;
}

/** Validate a BCP-47 language tag (private-use `x-…` included, wildcards excluded by callers). */
export function isValidBcp47(tag: string): boolean {
  if (!tag || !/^[a-zA-Z0-9-]+$/.test(tag) || tag.startsWith("-") || tag.endsWith("-") || tag.includes("--")) {
    return false;
  }
  const parts = tag.split("-");
  if (parts[0]!.toLowerCase() === "x") {
    return parts.length >= 2 && parts.slice(1).every((part) => part.length <= 8);
  }
  if (!/^[a-zA-Z]{2,3}$/.test(parts[0]!) && !/^[a-zA-Z]{5,8}$/.test(parts[0]!)) {
    return false;
  }
  let index = 1;
  if (parts[index] && /^[a-zA-Z]{4}$/.test(parts[index]!)) index += 1;
  if (parts[index] && (/^[a-zA-Z]{2}$/.test(parts[index]!) || /^[0-9]{3}$/.test(parts[index]!))) index += 1;
  return parts.slice(index).every((part) => /^[a-zA-Z0-9]{5,8}$/.test(part));
}

/** Canonicalize casing (`bn-in` → `bn-IN`, `bn-latn` → `bn-Latn`) without changing subtags. */
export function normalizeLanguageTag(tag: string): string {
  const parts = tag.split("-");
  const language = parts[0]!.toLowerCase();
  if (language === "x") return ["x", ...parts.slice(1).map((part) => part.toLowerCase())].join("-");

  let script: string | null = null;
  let region: string | null = null;
  const rest: string[] = [];
  for (const part of parts.slice(1)) {
    if (!script && /^[a-zA-Z]{4}$/.test(part)) {
      script = part[0]!.toUpperCase() + part.slice(1).toLowerCase();
    } else if (!region && /^[a-zA-Z]{2}$/.test(part)) {
      region = part.toUpperCase();
    } else if (!region && /^[0-9]{3}$/.test(part)) {
      region = part;
    } else {
      rest.push(part.toLowerCase());
    }
  }
  return [language, script, region, ...rest].filter(Boolean).join("-");
}

function observedScript(text: string): DetectedScript {
  let bengali = 0;
  let latin = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= BENGALI_FIRST && code <= BENGALI_LAST) bengali += 1;
    else if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) latin += 1;
  }
  const total = bengali + latin;
  if (total === 0) return "latin";
  const bengaliShare = bengali / total;
  const latinShare = latin / total;
  if (bengaliShare >= 0.2 && latinShare >= 0.2) return "mixed";
  return bengali > 0 ? "bengali" : "latin";
}

/** Explicit romanised tokens found in Latin text; two or more are required. */
function banglishEvidence(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return [...new Set(words.filter((word) => BANGLISH_TOKENS.has(word)))];
}

function fromDeclaration(
  declaration: { value: string; source: string },
  script: DetectedScript,
  banglish: string[],
): DetectedLanguage {
  const tag = normalizeLanguageTag(declaration.value);
  const languageRoot = tag.split("-")[0]!.toLowerCase();
  const agrees =
    (languageRoot === "bn" && (script === "bengali" || banglish.length >= 2)) ||
    (languageRoot !== "bn" && script === "latin" && banglish.length < 2);
  const evidence = [`${declaration.source}="${declaration.value}"`, `observed:${script}`];
  if (banglish.length >= 2) evidence.push(`romanised tokens: ${banglish.join(", ")}`);
  return {
    language: tag,
    script,
    confidence: agrees ? 0.95 : 0.55,
    evidence,
  };
}

/** Detect the page language from explicit declarations first, then text evidence. */
export function detectLanguage(input: LanguageDetectionInput): DetectedLanguage {
  const text = [input.title, input.text].filter(Boolean).join(" ");
  const script = observedScript(text);
  const banglish = script === "latin" ? banglishEvidence(text) : [];

  const candidates = [
    { value: input.htmlLang, source: "html lang" },
    { value: input.contentLanguage, source: "Content-Language" },
    {
      value: input.hreflangAlternates?.find(
        (alternate) => alternate.lang !== "x-default" && isValidBcp47(alternate.lang),
      )?.lang,
      source: "hreflang",
    },
  ];
  const declared = candidates.find(
    (candidate): candidate is { value: string; source: string } =>
      typeof candidate.value === "string" && candidate.value.trim().length > 0 && isValidBcp47(candidate.value.trim()),
  );
  if (declared) return fromDeclaration({ ...declared, value: declared.value.trim() }, script, banglish);

  if (script === "bengali") {
    return {
      language: "bn",
      script,
      confidence: 0.9,
      evidence: ["Bengali Unicode range U+0980–U+09FF"],
    };
  }
  if (script === "mixed") {
    return {
      language: "bn",
      script,
      confidence: 0.6,
      evidence: ["mixed Bengali/Latin script; no explicit language declaration"],
    };
  }
  if (banglish.length >= 2) {
    return {
      language: "bn-Latn",
      script,
      confidence: Math.min(0.8, 0.55 + banglish.length * 0.05),
      evidence: [`romanised tokens: ${banglish.join(", ")}`, "no explicit language declaration"],
    };
  }
  return {
    language: "en",
    script,
    confidence: 0.5,
    evidence: ["no valid declaration", "no Bengali or Banglish evidence"],
  };
}

/**
 * Detect a title that mixes scripts/languages, or a Banglish title on a page
 * declared English. Returns `null` when the title is consistent.
 */
export function detectMixedLanguageTitle(
  title: string | null | undefined,
  declaredLanguage?: string | null,
): DetectedLanguage | null {
  if (!title) return null;
  const script = observedScript(title);
  const banglish = banglishEvidence(title);
  const declared =
    declaredLanguage && isValidBcp47(declaredLanguage) ? normalizeLanguageTag(declaredLanguage) : null;
  const root = declared?.split("-")[0]!.toLowerCase() ?? null;

  const mixed =
    script === "mixed" ||
    (script === "bengali" && root === "en") ||
    (script === "latin" && banglish.length >= 2 && root === "en");
  if (!mixed) return null;

  const evidence = [`observed:${script}`];
  if (declared) evidence.push(`html lang="${declared}"`);
  if (banglish.length >= 2) evidence.push(`romanised tokens: ${banglish.join(", ")}`);
  const observedLanguage =
    script === "mixed"
      ? (declared ?? "en")
      : script === "bengali"
        ? "bn"
        : banglish.length >= 2
          ? "bn-Latn"
          : (declared ?? "en");
  return {
    language: observedLanguage,
    script,
    confidence: script === "mixed" ? 0.9 : 0.75,
    evidence,
  };
}
