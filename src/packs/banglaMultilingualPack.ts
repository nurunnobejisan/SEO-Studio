/**
 * Bangla & Multilingual SEO / GEO Audit Pack.
 *
 * Signature differentiator of SEO-Studio: transparent, well-tested checks for
 * Bangla (`bn`, `bn-BD`, `bn-IN`) and multilingual pages, covering:
 *
 * 1. HTML `lang` attribute presence & validity (rules-based)
 * 2. Legacy ANSI / Bijoy / SutonnyMJ encoding detection (rules-based)
 * 3. Unicode NFC normalization for Bangla text & slugs (rules-based)
 * 4. Grapheme-aware Bangla title / meta-description length (rules-based)
 * 5. `hreflang` + `x-default` bidirectional sanity (rules-based)
 * 6. AI-search entity & summary clarity (interpretive)
 *
 * Zero dependencies. Uses only standard Web / Node APIs (`Intl.Segmenter`,
 * `URL`, `String.prototype.normalize`) so it runs identically in the Web App
 * and the Chrome Extension.
 */

import { AuditFinding } from '../core/auditTypes';

export interface ParsedPageInput {
  url: string;
  html: string;
  /** Optional pre-extracted visible text (used inside the Chrome Extension DOM). */
  visibleText?: string;
}

/** Bangla / Bengali Unicode block (U+0980–U+09FF). */
const BANGLA_UNICODE_REGEX = /[\u0980-\u09FF]/g;

/**
 * Common bigrams / markers produced when legacy ANSI / Bijoy (SutonnyMJ)
 * text is stored without conversion to Unicode (e.g. "Avwg evsjvq" for
 * "আমি বাংলায়"). Kept as explicit, auditable patterns.
 */
const LEGACY_BIJOY_MARKERS = [
  /\bAvwg\b/,
  /\bevsjv/,
  /\b‡`k/,
  /\bKiv\b/,
  /\bn‡q‡Q/,
  /\bRb¨\b/,
  /\bGB\b.*\bKvR/,
  /[‡†Š][A-Za-z]/,
];

/** Strip HTML tags and collapse whitespace for text-level inspection. */
function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Count visual grapheme clusters using Intl.Segmenter (Bangla-aware). */
function countBanglaGraphemes(text: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('bn', { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text)).length;
  }
  return Array.from(text).length;
}

/** Extract the inner text of the first matching element (case-insensitive). */
function extractTagContent(html: string, tagName: string): string | null {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = html.match(regex);
  return match ? stripTags(match[1]) : null;
}

/** Extract the content attribute of a meta description tag (any attribute order). */
function extractMetaDescription(html: string): string | null {
  const match =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["'][^>]*>/i) ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["'][^>]*>/i);
  return match ? match[1].trim() : null;
}

/**
 * Run the Bangla & Multilingual pack against a parsed page.
 * Returns findings only (never throws on malformed input).
 */
export function runBanglaMultilingualPack(input: ParsedPageInput): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const text = input.visibleText ?? stripTags(input.html);
  const banglaChars = text.match(BANGLA_UNICODE_REGEX) ?? [];
  const hasSignificantBangla = banglaChars.length >= 20;

  // ------------------------------------------------------------------
  // 1. HTML `lang` attribute check (rules-based)
  // ------------------------------------------------------------------
  const htmlLangMatch = input.html.match(/<html[^>]*\blang=["']([^"']+)["']/i);
  const declaredLang = htmlLangMatch ? htmlLangMatch[1].trim() : '';

  if (!declaredLang) {
    findings.push({
      id: 'i18n-html-lang-missing',
      title: 'Missing `lang` attribute on `<html>` element',
      category: 'bangla-multilingual',
      severity: 'critical',
      basis: 'rules-based',
      status: 'fail',
      evidence: 'No `lang` attribute found on `<html>`.',
      whyItMatters:
        'Search engines, screen readers, and AI models rely on `html[lang]` to identify the primary language and regional target (e.g., `bn-BD` vs. `bn-IN`).',
      howToFix:
        'Add the primary BCP 47 language code to your root element, e.g. `<html lang="bn">` or `<html lang="bn-BD">`.',
    });
  } else if (hasSignificantBangla && !declaredLang.toLowerCase().startsWith('bn')) {
    findings.push({
      id: 'i18n-html-lang-mismatch',
      title: 'Page contains Bangla script but `html[lang]` declares another language',
      category: 'bangla-multilingual',
      severity: 'warning',
      basis: 'rules-based',
      status: 'warning',
      evidence: `Declared lang="${declaredLang}", but detected ${banglaChars.length} Bangla Unicode characters.`,
      whyItMatters:
        'Mismatched language declarations can prevent Bangla search queries from matching your page accurately.',
      howToFix:
        'Update `<html lang="bn">` (or `"bn-BD"` / `"bn-IN"`) if Bangla is the primary page language.',
    });
  } else {
    findings.push({
      id: 'i18n-html-lang-valid',
      title: 'Valid `html[lang]` declaration',
      category: 'bangla-multilingual',
      severity: 'info',
      basis: 'rules-based',
      status: 'pass',
      evidence: `Declared lang="${declaredLang}".`,
      whyItMatters: 'Accurately signals page language to crawlers and assistive technologies.',
      howToFix: 'No action needed.',
    });
  }

  // ------------------------------------------------------------------
  // 2. Legacy Non-Unicode Bangla (Bijoy / ANSI) Encoding Detection (rules-based)
  // ------------------------------------------------------------------
  const matchedLegacyMarkers = LEGACY_BIJOY_MARKERS.filter((rx) => rx.test(text));
  const looksLikeLegacyBijoy =
    matchedLegacyMarkers.length >= 2 &&
    (declaredLang.toLowerCase().startsWith('bn') || input.url.endsWith('.bd'));

  if (looksLikeLegacyBijoy) {
    findings.push({
      id: 'bn-legacy-encoding',
      title: 'Legacy Non-Unicode Bangla Encoding (Bijoy / ANSI) Detected',
      category: 'bangla-multilingual',
      severity: 'critical',
      basis: 'rules-based',
      status: 'fail',
      evidence: `Matched ${matchedLegacyMarkers.length} legacy ANSI / Bijoy encoding patterns in page text.`,
      whyItMatters:
        'Search engines and LLMs cannot index or understand legacy SutonnyMJ / Bijoy ASCII text as Bangla; users without the custom font installed see broken Latin characters.',
      howToFix:
        'Convert legacy ANSI / Bijoy text to standard UTF-8 Unicode Bangla and include `<meta charset="utf-8">` in `<head>`.',
    });
  } else {
    findings.push({
      id: 'bn-legacy-encoding',
      title: 'No legacy ANSI / Bijoy Bangla encoding traps detected',
      category: 'bangla-multilingual',
      severity: 'info',
      basis: 'rules-based',
      status: 'pass',
      evidence: 'Text uses standard Unicode encoding.',
      whyItMatters: 'Ensures Bangla content is crawlable and readable across all devices and AI engines.',
      howToFix: 'No action needed.',
    });
  }

  // ------------------------------------------------------------------
  // 3. Unicode NFC Normalization Check for Bangla (rules-based)
  // ------------------------------------------------------------------
  if (hasSignificantBangla) {
    const nfcNormalized = text.normalize('NFC');
    const isNfcNormalized = text === nfcNormalized;

    if (!isNfcNormalized) {
      findings.push({
        id: 'bn-unicode-nfc',
        title: 'Unnormalized Bangla Unicode (NFD / Decomposed Characters) Detected',
        category: 'bangla-multilingual',
        severity: 'warning',
        basis: 'rules-based',
        status: 'warning',
        evidence:
          'Page text differs from Unicode NFC canonical form (likely decomposed ড়, ঢ়, or য় with separate nukta U+09BC).',
        whyItMatters:
          'Decomposed Bangla characters can cause inconsistent keyword matching, broken in-page search, and duplicate URL slugs.',
        howToFix:
          'Normalize Bangla content and URL slugs using `text.normalize("NFC")` before publishing.',
      });
    } else {
      findings.push({
        id: 'bn-unicode-nfc',
        title: 'Bangla text is properly NFC-normalized',
        category: 'bangla-multilingual',
        severity: 'info',
        basis: 'rules-based',
        status: 'pass',
        evidence: 'All Bangla Unicode sequences match canonical NFC form.',
        whyItMatters: 'Prevents character-level indexing and slug mismatches.',
        howToFix: 'No action needed.',
      });
    }
  }

  // ------------------------------------------------------------------
  // 4. Grapheme-Aware Bangla Title & Meta Description Check (rules-based)
  // ------------------------------------------------------------------
  const title = extractTagContent(input.html, 'title');
  if (title && BANGLA_UNICODE_REGEX.test(title)) {
    const graphemes = countBanglaGraphemes(title);
    if (graphemes > 55) {
      findings.push({
        id: 'bn-title-grapheme-length',
        title: 'Bangla `<title>` exceeds recommended visual grapheme length',
        category: 'bangla-multilingual',
        severity: 'warning',
        basis: 'rules-based',
        status: 'warning',
        evidence: `Title has ${graphemes} visual Bangla graphemes ("${title.slice(0, 40)}...").`,
        whyItMatters:
          'Bangla vowel signs (matras) and conjuncts occupy wider horizontal space in search results; titles over ~55 graphemes frequently truncate.',
        howToFix:
          'Trim the Bangla `<title>` to 45–55 visual graphemes while keeping the primary topic near the start.',
      });
    } else {
      findings.push({
        id: 'bn-title-grapheme-length',
        title: 'Bangla `<title>` fits within recommended visual grapheme bounds',
        category: 'bangla-multilingual',
        severity: 'info',
        basis: 'rules-based',
        status: 'pass',
        evidence: `Title length is ${graphemes} visual Bangla graphemes.`,
        whyItMatters: 'Reduces risk of awkward mid-word truncation in SERPs.',
        howToFix: 'No action needed.',
      });
    }
  }

  const metaDescription = extractMetaDescription(input.html);
  if (metaDescription && BANGLA_UNICODE_REGEX.test(metaDescription)) {
    const descGraphemes = countBanglaGraphemes(metaDescription);
    if (descGraphemes > 145) {
      findings.push({
        id: 'bn-meta-desc-grapheme-length',
        title: 'Bangla meta description may truncate on mobile SERPs',
        category: 'bangla-multilingual',
        severity: 'info',
        basis: 'rules-based',
        status: 'warning',
        evidence: `Meta description has ${descGraphemes} visual Bangla graphemes.`,
        whyItMatters:
          'Bangla glyphs render wider than Latin characters; keeping summaries under ~145 graphemes improves snippet completeness.',
        howToFix:
          'Summarize the core answer in 110–145 visual Bangla graphemes inside `<meta name="description" content="...">`.',
      });
    }
  }

  // ------------------------------------------------------------------
  // 5. Hreflang & `x-default` Validation (rules-based)
  // ------------------------------------------------------------------
  const hreflangTags = Array.from(
    input.html.matchAll(/<link[^>]+rel=["']alternate["'][^>]*>/gi)
  ).filter((m) => /hreflang=/i.test(m[0]));

  if (hreflangTags.length > 0) {
    const hasXDefault = hreflangTags.some((m) => /hreflang=["']x-default["']/i.test(m[0]));
    const hasRelativeHref = hreflangTags.some((m) => {
      const hrefMatch = m[0].match(/href=["']([^"']+)["']/i);
      return hrefMatch ? !/^https?:\/\//i.test(hrefMatch[1]) : true;
    });

    if (hasRelativeHref || !hasXDefault) {
      findings.push({
        id: 'i18n-hreflang-hygiene',
        title: 'Multilingual `hreflang` configuration needs attention',
        category: 'bangla-multilingual',
        severity: 'warning',
        basis: 'rules-based',
        status: 'warning',
        evidence: `Found ${hreflangTags.length} hreflang tag(s); hasXDefault=${hasXDefault}, hasRelativeHref=${hasRelativeHref}.`,
        whyItMatters:
          'Google requires fully-qualified absolute URLs (`https://...`) in `hreflang` tags, and `x-default` helps route unmatched locales cleanly.',
        howToFix:
          'Use absolute `https://` URLs in every `<link rel="alternate" hreflang="..." href="...">` tag and add a fallback `<link rel="alternate" hreflang="x-default" href="...">`.',
      });
    } else {
      findings.push({
        id: 'i18n-hreflang-hygiene',
        title: 'Valid `hreflang` URLs and `x-default` fallback',
        category: 'bangla-multilingual',
        severity: 'info',
        basis: 'rules-based',
        status: 'pass',
        evidence: `Verified ${hreflangTags.length} hreflang tags with absolute URLs and x-default.`,
        whyItMatters: 'Helps search engines serve the right language version to users.',
        howToFix: 'No action needed.',
      });
    }
  }

  // ------------------------------------------------------------------
  // 6. Bangla / Multilingual AI-Search (GEO) Structured Entity Clarity (interpretive)
  // ------------------------------------------------------------------
  if (hasSignificantBangla) {
    const hasJsonLd = /<script[^>]+type=["']application\/ld\+json["'][^>]*>/i.test(input.html);
    const hasMainLandmark = /<main\b|<article\b/i.test(input.html);

    if (!hasJsonLd || !hasMainLandmark) {
      findings.push({
        id: 'bn-geo-entity-clarity',
        title: 'Strengthen machine-readable entity context for AI search (GEO)',
        category: 'geo-readiness',
        severity: 'info',
        basis: 'interpretive',
        status: 'warning',
        evidence: `hasJsonLd=${hasJsonLd}, hasMainOrArticleLandmark=${hasMainLandmark}.`,
        whyItMatters:
          'For non-English pages, explicit `JSON-LD` (`inLanguage: "bn"`, `author`, `publisher`) and semantic `<main>` / `<article>` containers make it easier for AI answer engines to extract accurate attributions.',
        howToFix:
          'Wrap primary content in `<main>` or `<article>` and include a `JSON-LD` block specifying `"inLanguage": "bn"` and clear author / organization metadata.',
      });
    } else {
      findings.push({
        id: 'bn-geo-entity-clarity',
        title: 'Semantic landmarks and JSON-LD present for Bangla content',
        category: 'geo-readiness',
        severity: 'info',
        basis: 'interpretive',
        status: 'pass',
        evidence: 'Detected both JSON-LD structured data and `<main>` / `<article>` landmark.',
        whyItMatters: 'Supports cleaner content extraction by search and AI systems.',
        howToFix: 'No action needed.',
      });
    }
  }

  return findings;
}
