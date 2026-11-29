/**
 * Pure contracts for multilingual SEO checks (WS2).
 *
 * No persistence, no client data and no network access live in this module.
 * Every value is derived from a page snapshot or operator-authored copy, so
 * the same code runs in the extension, the audit backend and unit tests.
 */

import type { IssueSeverity } from "../../../rules/types.ts";

/** Script observed in the page copy — never inferred from a domain or brand. */
export type DetectedScript = "latin" | "bengali" | "mixed";

export interface DetectedLanguage {
  /** BCP-47 tag. `bn-Latn` denotes romanised Bengali ("Banglish"). */
  language: string;
  /** Script actually observed in the text, which may disagree with markup. */
  script: DetectedScript;
  /** Heuristic 0..1 signal strength, not a measurement. */
  confidence: number;
  /** Explicit reasons for this result (markup source, Unicode range, tokens). */
  evidence: string[];
}

export type HreflangIssueCode =
  | "invalid_bcp47"
  | "invalid_href"
  | "missing_self_reference"
  | "missing_return_tag"
  | "missing_x_default"
  | "canonical_conflict"
  | "duplicate_language";

export interface HreflangIssue {
  code: HreflangIssueCode;
  severity: IssueSeverity;
  /** Page being validated (the one that carries the bad or missing tag). */
  url: string;
  /** Language of the offending/missing alternate; empty when not applicable. */
  lang: string;
  /** Actionable, evidence-only description. No invented metrics. */
  detail: string;
}

/**
 * Operator-authored localized copy. Absent keys are simply not provided;
 * nothing here is machine-translated or published automatically.
 */
export interface LanguageVariant {
  en?: string;
  bn?: string;
  banglish?: string;
}
