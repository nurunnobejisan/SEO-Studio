/**
 * Multilingual SEO (WS2, PR 2a) — pure contracts for language detection and
 * hreflang cluster validation. See docs/adr/ADR-v4-00-roadmap.md §4.
 *
 * Design constraints (ADR §4 risks):
 *   - never guess pixel widths or script provenance without evidence;
 *   - Banglish classification always carries explicit evidence tokens and a
 *     confidence, and is never auto-published;
 *   - hreflang reciprocity is validated across the whole cluster, not a page.
 */

/** The three scripts the SEO studio reasons about (ADR §4). */
export type ContentScript = "latin" | "bengali" | "mixed";

export interface DetectedLanguage {
  /** Best-effort BCP-47 tag: declared value, else script-derived (bn, bn-Latn, en). */
  language: string;
  script: ContentScript;
  /** 0–1; declared signals score high, heuristics lower. */
  confidence: number;
  /** Human-readable reasons, ordered strongest first. */
  evidence: string[];
}

export type HreflangSeverity = "error" | "warning" | "info";

export interface HreflangIssue {
  code:
    | "invalid_lang_tag"
    | "missing_self_reference"
    | "missing_reciprocal"
    | "hreflang_canonical_conflict"
    | "duplicate_lang";
  severity: HreflangSeverity;
  /** Page the issue was found on. */
  url: string;
  /** Alternate language tag involved, when applicable. */
  lang: string | null;
  detail: string;
}

export interface HreflangAlternate {
  lang: string;
  href: string;
}

/** One page of an hreflang cluster (the minimal slice the validator needs). */
export interface HreflangClusterPage {
  url: string;
  hreflangAlternates?: HreflangAlternate[] | null;
  canonical?: string | null;
}

export interface LanguageVariant {
  en?: string;
  bn?: string;
  /** Romanized Bengali (Banglish) — never auto-published. */
  banglish?: string;
}
