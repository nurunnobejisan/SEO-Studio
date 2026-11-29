/**
 * Universal Mode — International SEO rules (WS2).
 *
 * Read-only by design: hreflang problems and mixed-language titles are
 * reported, never auto-corrected. Translation and alternate URL changes stay
 * with a human operator.
 */

import type { AuditIssue, AuditRule } from "../types.ts";
import { makeIssue } from "../issues.ts";
import {
  detectMixedLanguageTitle,
  validateHreflangCluster,
} from "../../src/core/i18n-seo/index.ts";

export const hreflangRule: AuditRule = {
  id: "universal/international/hreflang",
  pillar: "technical",
  description: "Declared hreflang clusters must be valid, self-referencing and reciprocal.",
  evaluate({ snapshot }): AuditIssue[] {
    const alternates = snapshot.hreflangAlternates ?? [];
    if (alternates.length === 0) return [];
    return validateHreflangCluster({
      page: { url: snapshot.url, canonical: snapshot.canonical, alternates },
    }).map((finding) =>
      makeIssue({
        issueId: `iss_hreflang_${finding.code}`,
        category: "technical",
        severity: finding.severity,
        fixable: false,
        cmsTargetField: null,
        currentValue: finding.lang,
        selector: 'link[rel="alternate"][hreflang]',
        recommendedAction: finding.detail,
      }),
    );
  },
};

export const mixedLanguageTitleRule: AuditRule = {
  id: "universal/international/mixed-title",
  pillar: "metadata",
  description: "A title should stay in one language; mixed en/bn/Banglish titles are reported for review.",
  evaluate({ snapshot }): AuditIssue[] {
    const finding = detectMixedLanguageTitle(snapshot.title, snapshot.language);
    if (!finding) return [];
    return [
      makeIssue({
        issueId: "iss_mixed_language_title",
        category: "metadata",
        severity: "low",
        fixable: false,
        cmsTargetField: "title",
        currentValue: snapshot.title,
        selector: "head > title",
        recommendedAction:
          "Use one language in the title or provide operator-reviewed localized variants; never auto-translate or publish without approval.",
      }),
    ];
  },
};

export const INTERNATIONAL_RULES: AuditRule[] = [hreflangRule, mixedLanguageTitleRule];
