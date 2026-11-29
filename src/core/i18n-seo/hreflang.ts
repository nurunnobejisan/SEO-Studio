/**
 * Hreflang cluster validation (WS2).
 *
 * Reads only declared alternates and canonical URLs. Reciprocity is checked
 * against the supplied cluster because a single page cannot prove that a
 * remote page links back. `x-default` is a hreflang wildcard, not a BCP-47 tag.
 */

import { isValidBcp47 } from "./detect.ts";
import type { HreflangIssue } from "./types.ts";

export interface HreflangPage {
  url: string;
  canonical?: string | null;
  alternates: ReadonlyArray<{ lang: string; href: string }>;
}

export interface HreflangClusterInput {
  page: HreflangPage;
  /** Other pages in the same cluster; omit when only one page is available. */
  cluster?: ReadonlyArray<HreflangPage>;
}

/** Normalize an absolute http(s) URL for comparison; invalid values are unchanged. */
export function normalizeHttpUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return value.trim();
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();
    const path = url.pathname.replace(/\/+$/, "") || "/";
    return `${url.protocol}//${url.host}${path}${url.search}`;
  } catch {
    return value.trim();
  }
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function issue(
  code: HreflangIssue["code"],
  severity: HreflangIssue["severity"],
  url: string,
  lang: string,
  detail: string,
): HreflangIssue {
  return { code, severity, url, lang, detail };
}

/** Validate one page against its declared alternates and optional cluster. */
export function validateHreflangCluster(input: HreflangClusterInput): HreflangIssue[] {
  const { page, cluster = [] } = input;
  const issues: HreflangIssue[] = [];
  const alternates = page.alternates;
  const selfUrl = normalizeHttpUrl(page.url);
  const validAlternates: Array<{ lang: string; href: string; normalized: string }> = [];

  for (const alternate of alternates) {
    const lang = alternate.lang?.trim() ?? "";
    if (lang !== "x-default" && !isValidBcp47(lang)) {
      issues.push(
        issue(
          "invalid_bcp47",
          "high",
          page.url,
          lang,
          `hreflang="${lang}" is not a valid BCP-47 tag; use a tag such as "bn-IN" or the wildcard "x-default".`,
        ),
      );
    }
    if (!isAbsoluteHttpUrl(alternate.href)) {
      issues.push(
        issue(
          "invalid_href",
          "high",
          page.url,
          lang,
          `hreflang="${lang}" has a non-absolute href; use a full https:// URL.`,
        ),
      );
      continue;
    }
    validAlternates.push({ lang, href: alternate.href, normalized: normalizeHttpUrl(alternate.href) });
  }

  if (!validAlternates.some((alternate) => alternate.normalized === selfUrl)) {
    issues.push(
      issue(
        "missing_self_reference",
        "medium",
        page.url,
        "",
        "This page is not in its own hreflang alternates; add a self-referencing link rel=\"alternate\" tag.",
      ),
    );
  }

  const languages = new Set(
    validAlternates.map((alternate) => alternate.lang.toLowerCase()).filter((lang) => lang !== "x-default"),
  );
  if (languages.size > 1 && !validAlternates.some((alternate) => alternate.lang.toLowerCase() === "x-default")) {
    issues.push(
      issue(
        "missing_x_default",
        "low",
        page.url,
        "x-default",
        "Multiple language alternates are declared without x-default; add an x-default URL for unmatched locales.",
      ),
    );
  }

  const clusterByUrl = new Map(cluster.map((entry) => [normalizeHttpUrl(entry.url), entry]));
  // A return tag must name the language of the *source* page, not the language
  // of the outbound tag. x-default reciprocity is the shared wildcard URL and
  // is covered by presence/uniqueness checks instead.
  const sourceLang = validAlternates.find(
    (alternate) => alternate.normalized === selfUrl && alternate.lang !== "x-default",
  )?.lang;
  for (const alternate of validAlternates) {
    if (alternate.lang === "x-default") continue;
    const target = clusterByUrl.get(alternate.normalized);
    if (!target) continue;
    const returns = target.alternates.some(
      (candidate) =>
        normalizeHttpUrl(candidate.href) === selfUrl &&
        (!sourceLang || candidate.lang.trim() === sourceLang),
    );
    if (!returns) {
      issues.push(
        issue(
          "missing_return_tag",
          "high",
          page.url,
          alternate.lang,
          `Alternate ${alternate.href} does not declare a reciprocal hreflang="${alternate.lang}" link back to ${page.url}.`,
        ),
      );
    }
  }

  if (page.canonical) {
    const canonical = normalizeHttpUrl(page.canonical);
    if (!canonical || !validAlternates.some((alternate) => alternate.normalized === canonical)) {
      issues.push(
        issue(
          "canonical_conflict",
          "medium",
          page.url,
          "",
          `Canonical ${page.canonical} is not among the hreflang alternates; align the canonical with this locale's alternate URL.`,
        ),
      );
    }
  }

  const seen = new Map<string, string>();
  for (const alternate of validAlternates) {
    const key = alternate.lang.toLowerCase();
    const previous = seen.get(key);
    if (previous !== undefined && previous !== alternate.normalized) {
      issues.push(
        issue(
          "duplicate_language",
          "low",
          page.url,
          alternate.lang,
          `hreflang="${alternate.lang}" points to more than one URL; declare exactly one alternate per language.`,
        ),
      );
    } else {
      seen.set(key, alternate.normalized);
    }
  }

  return issues;
}
