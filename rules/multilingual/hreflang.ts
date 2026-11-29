/**
 * hreflang cluster validation (WS2, PR 2a).
 *
 * Reciprocity is a cluster property: page A pointing at B only holds when B
 * points back at A. The validator takes the whole cluster (all pages with
 * their declared alternates and canonical) and reports issues per page.
 *
 * Severity: errors break Google's documented hreflang contract; warnings are
 * quality signals; info is advisory.
 */

import type { HreflangAlternate, HreflangClusterPage, HreflangIssue } from "./types.ts";
import { isValidLanguageTag } from "./detect.ts";

const X_DEFAULT = "x-default";

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    // Normalize a bare trailing slash on the origin-style root.
    return parsed.toString().replace(/\/$/, parsed.pathname === "/" ? "/" : "");
  } catch {
    return url.trim().replace(/\/+$/, "");
  }
}

function sameUrl(a: string, b: string): boolean {
  return normalizeUrl(a) === normalizeUrl(b);
}

function validAlternates(page: HreflangClusterPage): HreflangAlternate[] {
  return page.hreflangAlternates ?? [];
}

export interface ValidateHreflangOptions {
  /**
   * Check that every alternate target is part of `pages` and links back
   * (default true). Pass false when auditing a single page in isolation —
   * reciprocity is a cluster property and cannot be judged from one page
   * without false positives.
   */
  checkReciprocity?: boolean;
}

/**
 * Validate an hreflang cluster. Every page in `pages` participates in the
 * reciprocity graph, including pages with no declared alternates (their
 * absence is only an issue when another page points at them).
 */
export function validateHreflangCluster(
  pages: HreflangClusterPage[],
  options: ValidateHreflangOptions = {},
): HreflangIssue[] {
  const issues: HreflangIssue[] = [];
  const checkReciprocity = options.checkReciprocity ?? true;

  for (const page of pages) {
    const alternates = validAlternates(page);
    const declaredLangs = new Set<string>();

    for (const alternate of alternates) {
      const lang = alternate.lang.trim();
      const isXDefault = lang.toLowerCase() === X_DEFAULT;

      if (declaredLangs.has(lang.toLowerCase())) {
        issues.push({
          code: "duplicate_lang",
          severity: "warning",
          url: page.url,
          lang,
          detail: `hreflang "${lang}" is declared more than once`,
        });
      }
      declaredLangs.add(lang.toLowerCase());

      if (!isXDefault && !isValidLanguageTag(lang)) {
        issues.push({
          code: "invalid_lang_tag",
          severity: "error",
          url: page.url,
          lang,
          detail: `"${lang}" is not a valid BCP-47 language tag`,
        });
        continue;
      }

      if (!isXDefault) {
        // Reciprocity: the target must declare this page back. Only checkable
        // when the whole cluster (or at least the targets) were audited.
        if (!checkReciprocity) {
          continue;
        }
        const target = pages.find((candidate) => sameUrl(candidate.url, alternate.href));
        if (!target) {
          issues.push({
            code: "missing_reciprocal",
            severity: "error",
            url: page.url,
            lang,
            detail: `alternate ${alternate.href} is not part of the audited cluster`,
          });
        } else {
          const back = validAlternates(target).find(
            (candidate) => candidate.lang.toLowerCase() !== X_DEFAULT && sameUrl(candidate.href, page.url),
          );
          if (!back) {
            issues.push({
              code: "missing_reciprocal",
              severity: "error",
              url: page.url,
              lang,
              detail: `${target.url} does not return the link to ${page.url}`,
            });
          }
        }
      }
    }

    // Self-reference: a cluster page must list itself under its own language.
    const selfListed = alternates.some(
      (alternate) => alternate.lang.toLowerCase() !== X_DEFAULT && sameUrl(alternate.href, page.url),
    );
    if (alternates.length > 0 && !selfListed) {
      issues.push({
        code: "missing_self_reference",
        severity: "warning",
        url: page.url,
        lang: null,
        detail: `page declares hreflang alternates but never references itself`,
      });
    }

    // Canonical conflict: with alternates declared, the canonical must either
    // be the page itself or one of the declared targets — never a stranger.
    if (alternates.length > 0 && page.canonical) {
      const canonicalOk =
        sameUrl(page.canonical, page.url) ||
        alternates.some((alternate) => sameUrl(alternate.href, page.canonical!));
      if (!canonicalOk) {
        issues.push({
          code: "hreflang_canonical_conflict",
          severity: "error",
          url: page.url,
          lang: null,
          detail: `canonical ${page.canonical} points outside the hreflang cluster`,
        });
      }
    }
  }

  return issues;
}
