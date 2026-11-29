/**
 * Universal Rule Engine — Pillar 4: Technical & Schema — Multilingual (WS2)
 *
 * Per-page language and hreflang hygiene. The full cluster reciprocity check
 * lives in rules/multilingual/hreflang.ts and runs over multi-page audits; a
 * single-page audit deliberately skips it (a page cannot be expected to see
 * its alternates' back-links) and reports only the per-page contract:
 * declared-language validity, hreflang tag validity, duplicates,
 * self-reference and canonical consistency.
 */

import type { AuditIssue, AuditRule } from "../types.ts";
import { makeIssue } from "../issues.ts";
import { detectLanguage, validateHreflangCluster } from "../multilingual/index.ts";

const SEVERITY_BY_CODE: Record<string, "high" | "medium" | "low"> = {
  invalid_lang_tag: "medium",
  hreflang_canonical_conflict: "high",
  duplicate_lang: "low",
  missing_self_reference: "low",
};

function detectIssue(
  issueId: string,
  severity: "high" | "medium" | "low",
  currentValue: string | number | boolean | null,
  selector: string,
  recommendedAction: string,
  fixable = false,
): AuditIssue {
  return makeIssue({
    issueId,
    category: "technical",
    severity,
    fixable,
    currentValue,
    selector,
    recommendedAction,
  });
}

export const htmlLangPresenceRule: AuditRule = {
  id: "universal/technical/html-lang",
  pillar: "technical",
  description: "Every page should declare its language via <html lang> for search and screen readers.",
  evaluate({ snapshot }) {
    const declared = snapshot.language?.trim() ?? "";
    if (declared.length > 0) {
      return [];
    }
    const detected = detectLanguage({
      text: snapshot.textContent,
      hreflangAlternates: snapshot.hreflangAlternates ?? null,
    });
    return [
      detectIssue(
        "missing_html_lang",
        "low",
        null,
        "html",
        `Declare <html lang="…"> — content reads as ${detected.language} (${detected.script} script).`,
      ),
    ];
  },
};

export const htmlLangValidityRule: AuditRule = {
  id: "universal/technical/html-lang-valid",
  pillar: "technical",
  description: "A declared <html lang> must be a well-formed BCP-47 tag.",
  evaluate({ snapshot }) {
    const declared = snapshot.language?.trim() ?? "";
    if (declared.length === 0) {
      return []; // absence is htmlLangPresenceRule's finding, not this one's
    }
    const detected = detectLanguage({
      text: snapshot.textContent,
      htmlLang: declared,
      hreflangAlternates: snapshot.hreflangAlternates ?? null,
    });
    const malformed = detected.evidence.some((entry) => entry.includes("not a valid BCP-47"));
    if (malformed) {
      return [
        detectIssue(
          "invalid_html_lang",
          "medium",
          declared,
          "html",
          `Replace "${declared}" with a valid BCP-47 tag (e.g. "en", "bn", "bn-Latn").`,
        ),
      ];
    }
    const disagrees = detected.evidence.some((entry) => entry.includes("disagrees"));
    if (disagrees) {
      return [
        detectIssue(
          "html_lang_script_mismatch",
          "low",
          declared,
          "html",
          `Declared language "${declared}" disagrees with the page's script analysis (${detected.script}) — verify the tag.`,
        ),
      ];
    }
    return [];
  },
};

export const hreflangHygieneRule: AuditRule = {
  id: "universal/technical/hreflang-hygiene",
  pillar: "technical",
  description:
    "Declared hreflang alternates must use valid BCP-47 tags, reference themselves once and keep the canonical inside the cluster.",
  evaluate({ snapshot }) {
    const alternates = snapshot.hreflangAlternates ?? [];
    if (alternates.length === 0) {
      return [];
    }
    // Single-page audit: reciprocity is judged by the multi-page cluster run,
    // never from one page (would flag every legitimate cross-page link).
    const issues = validateHreflangCluster([{ ...snapshot, hreflangAlternates: alternates }], {
      checkReciprocity: false,
    });
    return issues
      .filter((issue) => SEVERITY_BY_CODE[issue.code] !== undefined)
      .map((issue) =>
        detectIssue(
          `hreflang_${issue.code}`,
          SEVERITY_BY_CODE[issue.code]!,
          issue.lang,
          "head link[rel=alternate]",
          issue.detail,
        ),
      );
  },
};

export const MULTILINGUAL_RULES: AuditRule[] = [
  htmlLangPresenceRule,
  htmlLangValidityRule,
  hreflangHygieneRule,
];
