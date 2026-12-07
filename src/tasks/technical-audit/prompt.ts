import type { CrawlPageRecord, CrawlRunRecord } from "@/core/crawler";
import type { Property } from "@/lib/types";
import {
  extractJsonArray,
  formatVerticalLabel,
  type WebsiteVertical,
} from "@/tasks/_shared/website-vertical";
import { normalizeCanonicalUrl } from "../../../validators/canonicalNormalizer";
import {
  technicalAuditRowSchema,
  type CanonicalConsistencyAssessment,
  type TechnicalAuditRowDraft,
  type TechnicalAuditSummary,
  type TechnicalFinding,
} from "./schema";

/**
 * Compare the effective canonical with the normalised form of the crawled final
 * URL, using the canonical normalizer already used elsewhere in the repo.
 * This is measured only when a 200 response was captured; otherwise the result
 * is `unavailable` (never a score of 0, which would imply an absent canonical).
 */
export function assessCanonicalConsistency(page: CrawlPageRecord): CanonicalConsistencyAssessment {
  const unavailable = (reason: string): CanonicalConsistencyAssessment => ({
    url: page.url,
    effectiveCanonical: page.canonical ?? null,
    expectedCanonical: null,
    status: "unavailable",
    provenance: "unavailable",
    reason,
  });

  if (page.statusCode !== 200) {
    return unavailable(
      `HTTP status ${page.statusCode}: canonical consistency cannot be measured from this response`,
    );
  }
  if (!page.finalUrl) {
    return unavailable("No final URL was recorded: canonical consistency cannot be measured");
  }

  try {
    const expectedCanonical = normalizeCanonicalUrl(page.finalUrl);
    const effectiveCanonical = normalizeCanonicalUrl(page.canonical ?? page.finalUrl);
    if (effectiveCanonical === expectedCanonical) {
      return {
        url: page.url,
        effectiveCanonical,
        expectedCanonical,
        status: "consistent",
        provenance: "measured",
        reason: `Effective canonical matches the normalised final URL ${expectedCanonical}`,
      };
    }
    return {
      url: page.url,
      effectiveCanonical,
      expectedCanonical,
      status: "mismatch",
      provenance: "measured",
      reason: `Effective canonical ${effectiveCanonical} differs from the normalised expected canonical ${expectedCanonical}`,
    };
  } catch (err) {
    return unavailable(
      `Canonical URL could not be normalised: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export function detectDeterministicTechnicalFindings(
  crawlRun: CrawlRunRecord,
  pages: CrawlPageRecord[],
): { findings: TechnicalFinding[]; summary: TechnicalAuditSummary } {
  const findings: TechnicalFinding[] = [];
  const orphanSet = new Set(crawlRun.siteSummary.orphanPages);

  let brokenCount = 0;
  let redirectCount = 0;
  let jsRenderedCount = 0;
  let missingCanonicalCount = 0;
  let noindexCount = 0;
  let missingFromSitemapCount = 0;
  let slowPagesCount = 0;
  let canonicalMismatchCount = 0;
  let canonicalUnavailableCount = 0;

  for (const page of pages) {
    if (page.statusCode >= 400 || page.statusCode === 0) {
      brokenCount++;
      findings.push({
        url: page.url,
        category: "broken-link",
        severity: page.statusCode >= 500 || page.statusCode === 0 ? "critical" : "high",
        detail: `HTTP status ${page.statusCode}`,
      });
    }

    if (page.redirectChain.length > 0) {
      redirectCount++;
      findings.push({
        url: page.url,
        category: "redirect-chain",
        severity: page.redirectChain.length > 1 ? "high" : "medium",
        detail: `${page.redirectChain.length} redirect hop(s) -> ${page.finalUrl}`,
      });
    }

    if (orphanSet.has(page.url)) {
      findings.push({
        url: page.url,
        category: "orphan-page",
        severity: "medium",
        detail: "In sitemap or crawled, but 0 internal links point to this URL",
      });
    }

    if (page.needsJsRendering) {
      jsRenderedCount++;
      findings.push({
        url: page.url,
        category: "js-rendering",
        severity: "high",
        detail: "Empty or minimal SSR body; requires JS rendering for primary content",
      });
    }

    if (page.statusCode === 200 && !page.canonical) {
      missingCanonicalCount++;
      findings.push({
        url: page.url,
        category: "canonical",
        severity: "medium",
        detail: "Missing <link rel='canonical'> tag",
      });
    } else if (page.statusCode === 200 && page.canonical && page.canonical !== page.finalUrl) {
      findings.push({
        url: page.url,
        category: "canonical",
        severity: "medium",
        detail: `Canonical points to ${page.canonical} instead of ${page.finalUrl}`,
      });
    }

    const consistency = assessCanonicalConsistency(page);
    if (consistency.status === "mismatch") {
      canonicalMismatchCount++;
      findings.push({
        url: page.url,
        category: "canonical",
        severity: "medium",
        detail: `Canonical consistency (measured): ${consistency.reason}`,
        provenance: "measured",
        reason: consistency.reason,
      });
    } else if (consistency.status === "unavailable") {
      canonicalUnavailableCount++;
    }

    if ((page.robotsMeta ?? "").toLowerCase().includes("noindex")) {
      noindexCount++;
      findings.push({
        url: page.url,
        category: "indexability",
        severity: page.depth === 0 ? "critical" : "high",
        detail: `Robots meta directive: ${page.robotsMeta}`,
      });
    }

    if (page.statusCode === 200 && !page.inSitemap) {
      missingFromSitemapCount++;
      findings.push({
        url: page.url,
        category: "sitemap",
        severity: "low",
        detail: "Indexable 200 URL missing from XML sitemap",
      });
    }

    if (page.responseTimeMs > 1500) {
      slowPagesCount++;
      findings.push({
        url: page.url,
        category: "performance",
        severity: page.responseTimeMs > 3000 ? "high" : "medium",
        detail: `Slow TTFB / response time: ${page.responseTimeMs}ms`,
      });
    }
  }

  if (!crawlRun.siteSummary.robotsTxtPresent) {
    findings.push({
      url: "site-wide",
      category: "indexability",
      severity: "medium",
      detail: "No robots.txt detected at origin",
    });
  }

  return {
    findings,
    summary: {
      totalPages: pages.length,
      brokenCount,
      redirectCount,
      orphanCount: orphanSet.size,
      jsRenderedCount,
      missingCanonicalCount,
      noindexCount,
      missingFromSitemapCount,
      slowPagesCount,
      canonicalMismatchCount,
      canonicalUnavailableCount,
    },
  };
}

export function buildTechnicalAuditPrompt(opts: {
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">;
  findings: TechnicalFinding[];
  summary: TechnicalAuditSummary;
  vertical?: WebsiteVertical;
  feedback?: string[];
}): { system: string; prompt: string } {
  const verticalLabel = formatVerticalLabel(opts.vertical ?? "general");
  const system = `You are a Principal Technical SEO Engineer specializing in ${verticalLabel} websites.
Convert deterministic crawl findings into an actionable, prioritized Technical SEO Remediation Plan.

STRICT GROUNDING RULES:
- ONLY reference URLs and metrics present in the deterministic findings provided below.
- Do NOT invent URLs, status codes, Core Web Vitals scores, or server details not present in the input.
- Canonical-consistency findings are measured from the crawled HTTP response and the existing canonical normalizer; when a response is unavailable no canonical score or claim is inferred.
- Output ONLY a valid JSON array matching the requested schema.`;

  const feedbackBlock =
    opts.feedback && opts.feedback.length > 0
      ? `\n\nPREVIOUS VALIDATION FEEDBACK (FIX ALL):\n${opts.feedback.map((f) => `- ${f}`).join("\n")}`
      : "";

  const prompt = `WEBSITE / PROPERTY:
- Name: ${opts.property.name} (${opts.property.brand})
- Industry Vertical: ${verticalLabel}
- Location: ${opts.property.city}, ${opts.property.state}
- URL: ${opts.property.url ?? "N/A"}

CRAWL SUMMARY:
${JSON.stringify(opts.summary, null, 2)}

DETERMINISTIC FINDINGS (${opts.findings.length}):
${JSON.stringify(opts.findings.slice(0, 80), null, 2)}
${feedbackBlock}

Return ONLY a JSON array of objects with keys:
- "url": string (exact URL from findings, or "site-wide")
- "category": "broken-link" | "redirect-chain" | "orphan-page" | "js-rendering" | "canonical" | "indexability" | "sitemap" | "performance"
- "severity": "critical" | "high" | "medium" | "low"
- "issue": string (concise factual description of the detected problem)
- "recommendation": string (concrete engineering/SEO fix)
- "owner": "Dev" | "SEO" | "Content"
- "impact": string (expected SEO, crawlability, and organic conversion impact)`;

  return { system, prompt };
}

const SEVERITY_RANK: Record<TechnicalFinding["severity"], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function remediationForFinding(
  finding: TechnicalFinding,
  vertical: WebsiteVertical,
): Pick<TechnicalAuditRowDraft, "recommendation" | "owner" | "impact"> {
  const conversionGoal =
    vertical === "hotel"
      ? "direct bookings"
      : vertical === "ecommerce"
        ? "product discovery and checkout conversions"
        : vertical === "saas"
          ? "organic signups and trial conversions"
          : "organic visibility and user engagement";

  switch (finding.category) {
    case "broken-link":
      return {
        recommendation:
          "Restore the target page (200 OK) or add a permanent 301 redirect to the closest relevant live URL and update all internal links pointing here.",
        owner: "Dev",
        impact: `Eliminates crawl budget waste, prevents dead-end user journeys, and preserves link equity for ${conversionGoal}.`,
      };
    case "redirect-chain":
      return {
        recommendation:
          "Update internal links, canonicals, and sitemap entries to point directly to the final destination URL, collapsing multi-hop redirects into a single 301 hop.",
        owner: "Dev",
        impact: "Reduces latency, prevents crawl budget dilution, and passes full PageRank to the canonical URL.",
      };
    case "orphan-page":
      return {
        recommendation:
          "Add contextual internal links from high-authority navigation, hub, or category pages—or remove/noindex the URL if it should not be indexed.",
        owner: "Content",
        impact: "Improves internal link discovery, crawl frequency, and topical authority distribution.",
      };
    case "js-rendering":
      return {
        recommendation:
          "Implement Server-Side Rendering (SSR) or Static Site Generation (SSG) so primary HTML, headings, links, and metadata are present in the initial response.",
        owner: "Dev",
        impact: "Ensures search bots and AI crawlers can immediately index primary page content without delayed JS execution.",
      };
    case "canonical":
      return {
        recommendation:
          "Emit a self-referencing <link rel=\"canonical\" href=\"...\"> matching the normalized 200 final URL (or consolidate intentional duplicates cleanly).",
        owner: "SEO",
        impact: "Prevents duplicate URL indexing and consolidates ranking signals onto one authoritative URL.",
      };
    case "indexability":
      return {
        recommendation:
          finding.url === "site-wide"
            ? "Publish a valid /robots.txt file at the root domain declaring crawl rules and referencing your XML sitemap URL."
            : "Verify whether the noindex directive is intentional; remove noindex from revenue or core landing pages and align sitemap inclusion.",
        owner: "SEO",
        impact: "Protects critical pages from accidental de-indexing and clarifies crawl directives for search and AI bots.",
      };
    case "sitemap":
      return {
        recommendation:
          "Include this indexable HTTP 200 URL in the primary XML sitemap and ensure the sitemap only lists canonical 200 pages.",
        owner: "SEO",
        impact: "Accelerates search engine discovery and re-crawling of important site URLs.",
      };
    case "performance":
    default:
      return {
        recommendation:
          "Enable edge/page caching, optimize server TTFB, compress responses (Brotli/gzip), and defer non-critical render-blocking scripts.",
        owner: "Dev",
        impact: `Improves Core Web Vitals, crawl efficiency, and ${conversionGoal}.`,
      };
  }
}

export function buildDeterministicTechnicalAuditRows(
  findings: TechnicalFinding[],
  vertical: WebsiteVertical = "general",
): TechnicalAuditRowDraft[] {
  const ordered = [...findings].sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9),
  );

  return ordered.slice(0, 80).map((f) => {
    const { recommendation, owner, impact } = remediationForFinding(f, vertical);
    return technicalAuditRowSchema.parse({
      url: f.url,
      category: f.category,
      severity: f.severity,
      issue: f.detail,
      recommendation,
      owner,
      impact,
    });
  });
}

export function parseTechnicalAuditDraft(rawText: string): TechnicalAuditRowDraft[] {
  const parsed = extractJsonArray(rawText);
  if (!parsed) {
    throw new Error("Claude response did not contain a JSON array.");
  }

  return parsed.map((row) => technicalAuditRowSchema.parse(row));
}

