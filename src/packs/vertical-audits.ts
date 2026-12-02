/**
 * Deterministic runtime audit evaluators & opt-in templates for Vertical Packs #2-#6.
 *
 * Parity with Pack #1 (`hotel`):
 *   - Pack #2 (ecommerce): Product, Offer, AggregateRating, MerchantReturnPolicy,
 *     variant canonical / pagination traps, and out-of-stock handling.
 *   - Pack #3 (saas): SoftwareApplication / FAQPage JSON-LD, comparison-page GEO
 *     entity coverage, and llms.txt readiness.
 *   - Pack #4 (local-business): LocalBusiness / MedicalClinic NAP consistency,
 *     multi-location hreflang / geo-slug rules, and review schema provenance.
 *   - Pack #5 (publisher): NewsArticle / Article, author Person E-E-A-T entity
 *     signals, max-image-preview:large, and AI crawler policy checks.
 *   - Pack #6 (real-estate): RealEstateListing / Place structured data, faceted
 *     search crawl-budget rules, and expired-listing handling.
 */

import { checkAiCrawlers } from "../../rules/geo/ai-crawlers";
import { validateLlmsTxt } from "../../rules/geo/llms-txt";
import { validateHreflangCluster } from "../core/i18n-seo/hreflang";
import type { SeoTemplate } from "./hotel/templates";
import { getBookingFlowTemplate } from "./hotel/templates";
import { getEcommerceAuditTemplate } from "./ecommerce/templates";
import { getSaasAuditTemplate } from "./saas/templates";
import { getLocalBusinessAuditTemplate } from "./local-business/templates";
import { getPublisherAuditTemplate } from "./publisher/templates";
import { realEstatePack, REAL_ESTATE_PACK_META } from "./real-estate";
import { getRealEstateAuditTemplate } from "./real-estate/templates";
import { ALL_PACKS, findPack } from "./all";
import { PACK_CATALOG, type PackMeta } from "./catalog";
import type { Pack } from "./types";

export type VerticalAuditPackId =
  | "ecommerce"
  | "saas"
  | "local-business"
  | "publisher"
  | "real-estate";

export type VerticalFindingStatus = "pass" | "fail" | "warn" | "unavailable";
export type VerticalProvenance = "measured" | "estimated" | "unavailable";

export interface VerticalAuditFinding {
  id: string;
  check: string;
  status: VerticalFindingStatus;
  provenance: VerticalProvenance;
  detail: string;
  remediation?: string;
}

export interface VerticalPackAuditInput {
  url: string;
  canonicalUrl?: string | null;
  httpStatus?: number | null;
  title?: string | null;
  metaDescription?: string | null;
  robotsMeta?: string | null;
  bodyText?: string | null;
  headings?: string[];
  hasComparisonTable?: boolean;
  jsonLdNodes?: ReadonlyArray<Record<string, unknown>>;
  hreflangAlternates?: ReadonlyArray<{ lang: string; href: string }>;
  renderedNap?: {
    name?: string | null;
    address?: string | null;
    telephone?: string | null;
  };
  llmsTxt?: {
    statusCode: number | null;
    text?: string | null;
    error?: string;
  };
  robotsTxt?: {
    statusCode: number | null;
    text?: string | null;
    error?: string;
  };
}

export interface VerticalPackAuditResult {
  packId: VerticalAuditPackId;
  url: string;
  findings: VerticalAuditFinding[];
  summary: {
    passed: number;
    failed: number;
    warnings: number;
    unavailable: number;
  };
}

export const EXTENDED_PACKS: readonly Pack[] = [...ALL_PACKS, realEstatePack];
export const EXTENDED_PACK_CATALOG: readonly PackMeta[] = [...PACK_CATALOG, REAL_ESTATE_PACK_META];

export function findAnyPack(id: string): Pack | undefined {
  return findPack(id) ?? (id === realEstatePack.id ? realEstatePack : undefined);
}

export function getOptInAuditTemplates(): Record<string, SeoTemplate> {
  return {
    hotel: getBookingFlowTemplate(),
    ecommerce: getEcommerceAuditTemplate(),
    saas: getSaasAuditTemplate(),
    "local-business": getLocalBusinessAuditTemplate(),
    publisher: getPublisherAuditTemplate(),
    "real-estate": getRealEstateAuditTemplate(),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function flattenJsonLd(nodes: ReadonlyArray<Record<string, unknown>>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (item: unknown): void => {
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
      return;
    }
    const rec = asRecord(item);
    if (!rec) return;
    if (Array.isArray(rec["@graph"])) {
      for (const child of rec["@graph"]) visit(child);
    }
    if (rec["@type"] !== undefined) {
      out.push(rec);
    }
  };
  for (const node of nodes) visit(node);
  return out;
}

function nodeTypes(node: Record<string, unknown>): string[] {
  const raw = node["@type"];
  if (typeof raw === "string") return [raw];
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === "string");
  return [];
}

function findNodesByTypes(
  nodes: readonly Record<string, unknown>[],
  types: readonly string[],
): Record<string, unknown>[] {
  const wanted = new Set(types.map((t) => t.toLowerCase()));
  return nodes.filter((node) => nodeTypes(node).some((t) => wanted.has(t.toLowerCase())));
}

function hasField(node: Record<string, unknown>, key: string): boolean {
  const value = node[key];
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function missingFields(node: Record<string, unknown>, required: readonly string[]): string[] {
  return required.filter((field) => !hasField(node, field));
}

function finding(
  id: string,
  check: string,
  status: VerticalFindingStatus,
  provenance: VerticalProvenance,
  detail: string,
  remediation?: string,
): VerticalAuditFinding {
  return remediation ? { id, check, status, provenance, detail, remediation } : { id, check, status, provenance, detail };
}

function checkSchemaNode(
  id: string,
  label: string,
  nodes: readonly Record<string, unknown>[],
  types: readonly string[],
  required: readonly string[],
  remediation: string,
): VerticalAuditFinding {
  const matched = findNodesByTypes(nodes, types);
  if (matched.length === 0) {
    return finding(id, label, "fail", "measured", `No ${types.join("/")} JSON-LD node found.`, remediation);
  }
  const missing = missingFields(matched[0]!, required);
  if (missing.length > 0) {
    return finding(
      id,
      label,
      "fail",
      "measured",
      `${types[0]} is missing required field(s): ${missing.join(", ")}.`,
      remediation,
    );
  }
  return finding(id, label, "pass", "measured", `${types.join("/")} includes ${required.join(", ")}.`);
}

function collectNestedOffers(nodes: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  const direct = findNodesByTypes(nodes, ["Offer", "AggregateOffer"]);
  const nested: Record<string, unknown>[] = [];
  for (const node of nodes) {
    const offers = node.offers;
    if (Array.isArray(offers)) {
      for (const item of offers) {
        const rec = asRecord(item);
        if (rec) nested.push(rec);
      }
    } else {
      const rec = asRecord(offers);
      if (rec) nested.push(rec);
    }
  }
  return [...direct, ...nested];
}

function normalizePhone(raw: string): string {
  return raw.replace(/[^0-9+]/g, "");
}

function normalizeText(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

function extractAddressText(address: unknown): string {
  if (typeof address === "string") return address;
  const rec = asRecord(address);
  if (!rec) return "";
  return [rec.streetAddress, rec.addressLocality, rec.addressRegion, rec.postalCode]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");
}

/* ------------------------------------------------------------------ Pack 2 */

export function auditEcommercePack(input: VerticalPackAuditInput): VerticalPackAuditResult {
  const nodes = flattenJsonLd(input.jsonLdNodes ?? []);
  const findings: VerticalAuditFinding[] = [];

  findings.push(
    checkSchemaNode(
      "ecom-product-schema",
      "Product schema required fields",
      nodes,
      ["Product"],
      ["name", "image", "brand", "sku", "offers"],
      "Publish Product JSON-LD with name, image, brand, sku, and offers.",
    ),
  );

  const offers = collectNestedOffers(nodes);
  if (offers.length === 0) {
    findings.push(
      finding(
        "ecom-offer-schema",
        "Offer price & availability",
        "fail",
        "measured",
        "No Offer block found on Product or standalone JSON-LD.",
        "Attach Offer with priceCurrency, price, url, and availability.",
      ),
    );
  } else {
    const missing = missingFields(offers[0]!, ["priceCurrency", "price", "url", "availability"]);
    findings.push(
      missing.length > 0
        ? finding(
            "ecom-offer-schema",
            "Offer price & availability",
            "fail",
            "measured",
            `Offer missing: ${missing.join(", ")}.`,
            "Ensure Offer includes priceCurrency, price, url, and availability.",
          )
        : finding("ecom-offer-schema", "Offer price & availability", "pass", "measured", "Offer includes price, currency, URL, and availability."),
    );
  }

  const ratings = findNodesByTypes(nodes, ["AggregateRating"]);
  const nestedRating = nodes.map((n) => asRecord(n.aggregateRating)).find((r): r is Record<string, unknown> => r !== null);
  const ratingNode = ratings[0] ?? nestedRating ?? null;
  if (!ratingNode) {
    findings.push(
      finding(
        "ecom-aggregate-rating",
        "AggregateRating schema",
        "warn",
        "measured",
        "No AggregateRating node present (omit when unreviewed; add only if visible on-site reviews exist).",
      ),
    );
  } else {
    const hasCount = hasField(ratingNode, "reviewCount") || hasField(ratingNode, "ratingCount");
    const hasValue = hasField(ratingNode, "ratingValue");
    findings.push(
      hasValue && hasCount
        ? finding("ecom-aggregate-rating", "AggregateRating schema", "pass", "measured", "AggregateRating includes ratingValue and review/rating count.")
        : finding(
            "ecom-aggregate-rating",
            "AggregateRating schema",
            "fail",
            "measured",
            "AggregateRating must declare ratingValue and reviewCount or ratingCount.",
            "Include ratingValue and reviewCount backed by visible reviews.",
          ),
    );
  }

  const returnPolicies = findNodesByTypes(nodes, ["MerchantReturnPolicy"]);
  const nestedPolicy = offers.map((o) => asRecord(o.hasMerchantReturnPolicy)).find((p): p is Record<string, unknown> => p !== null);
  const policyNode = returnPolicies[0] ?? nestedPolicy ?? null;
  if (!policyNode) {
    findings.push(
      finding(
        "ecom-return-policy",
        "MerchantReturnPolicy schema",
        "fail",
        "measured",
        "No MerchantReturnPolicy declared in Offer or @graph.",
        "Add hasMerchantReturnPolicy with applicableCountry and returnPolicyCategory.",
      ),
    );
  } else {
    const missing = missingFields(policyNode, ["applicableCountry", "returnPolicyCategory"]);
    findings.push(
      missing.length > 0
        ? finding(
            "ecom-return-policy",
            "MerchantReturnPolicy schema",
            "fail",
            "measured",
            `MerchantReturnPolicy missing: ${missing.join(", ")}.`,
            "Add applicableCountry and returnPolicyCategory matching store policy.",
          )
        : finding("ecom-return-policy", "MerchantReturnPolicy schema", "pass", "measured", "MerchantReturnPolicy declares country and return category."),
    );
  }

  // Variant canonical & pagination trap check
  let variantTrapIssue: string | null = null;
  try {
    const parsedUrl = new URL(input.url);
    const hasVariantOrSort = ["variant", "color", "size", "sort", "filter"].some((p) => parsedUrl.searchParams.has(p));
    const pageParam = parsedUrl.searchParams.get("page");
    const canonical = input.canonicalUrl?.trim() ?? "";

    if (hasVariantOrSort) {
      if (!canonical) {
        variantTrapIssue = "Variant/filter URL lacks rel=canonical pointing to parent product/category.";
      } else {
        const parsedCan = new URL(canonical, input.url);
        if (["variant", "color", "size", "sort", "filter"].some((p) => parsedCan.searchParams.has(p))) {
          variantTrapIssue = "Canonical URL retains variant/sort query parameter instead of consolidating to parent.";
        }
      }
    } else if (pageParam && Number(pageParam) > 1 && canonical) {
      const parsedCan = new URL(canonical, input.url);
      if (parsedCan.searchParams.get("page") !== pageParam) {
        variantTrapIssue = `Paginated URL (?page=${pageParam}) canonicalises to a different page (pagination trap).`;
      }
    }
  } catch {
    variantTrapIssue = "Invalid URL format prevented canonical/pagination evaluation.";
  }
  findings.push(
    variantTrapIssue
      ? finding(
          "ecom-variant-pagination",
          "Variant canonical & pagination hygiene",
          "fail",
          "measured",
          variantTrapIssue,
          "Canonicalise variant/sort URLs to the parent URL and self-canonicalise ?page=2+ collection URLs.",
        )
      : finding("ecom-variant-pagination", "Variant canonical & pagination hygiene", "pass", "measured", "No variant canonical or pagination trap detected."),
  );

  // Out-of-stock handling
  const body = (input.bodyText ?? "").toLowerCase();
  const domOutOfStock = /\b(out of stock|sold out|currently unavailable|temporarily unavailable)\b/.test(body);
  const availValues = offers.map((o) => String(o.availability ?? "")).filter(Boolean);
  const schemaOutOfStock = availValues.some((v) => /outofstock|discontinued|soldout/i.test(v));
  const schemaInStock = availValues.some((v) => /instock/i.test(v));

  if (domOutOfStock && schemaInStock) {
    findings.push(
      finding(
        "ecom-out-of-stock",
        "Out-of-stock DOM vs Offer parity",
        "fail",
        "measured",
        "Page copy indicates out-of-stock while Offer.availability still reports InStock.",
        "Update Offer.availability to https://schema.org/OutOfStock or Discontinued.",
      ),
    );
  } else if (domOutOfStock && !schemaOutOfStock) {
    findings.push(
      finding(
        "ecom-out-of-stock",
        "Out-of-stock DOM vs Offer parity",
        "warn",
        "measured",
        "Page copy indicates out-of-stock; confirm Offer.availability emits OutOfStock explicitly.",
      ),
    );
  } else {
    findings.push(
      finding("ecom-out-of-stock", "Out-of-stock DOM vs Offer parity", "pass", "measured", "Stock state and Offer.availability are aligned."),
    );
  }

  return finalizeResult("ecommerce", input.url, findings);
}

/* ------------------------------------------------------------------ Pack 3 */

export function auditSaasPack(input: VerticalPackAuditInput): VerticalPackAuditResult {
  const nodes = flattenJsonLd(input.jsonLdNodes ?? []);
  const findings: VerticalAuditFinding[] = [];

  findings.push(
    checkSchemaNode(
      "saas-software-app",
      "SoftwareApplication JSON-LD",
      nodes,
      ["SoftwareApplication", "WebApplication", "MobileApplication"],
      ["name", "description", "url", "applicationCategory"],
      "Publish SoftwareApplication JSON-LD with name, description, url, and applicationCategory.",
    ),
  );

  const faqNodes = findNodesByTypes(nodes, ["FAQPage"]);
  if (faqNodes.length === 0) {
    findings.push(
      finding(
        "saas-faqpage",
        "FAQPage JSON-LD",
        "warn",
        "measured",
        "No FAQPage markup present; add Question/mainEntity pairs on pricing or product pages.",
      ),
    );
  } else {
    const mainEntity = faqNodes[0]!.mainEntity;
    findings.push(
      Array.isArray(mainEntity) && mainEntity.length > 0
        ? finding("saas-faqpage", "FAQPage JSON-LD", "pass", "measured", `FAQPage declares ${mainEntity.length} Question item(s).`)
        : finding("saas-faqpage", "FAQPage JSON-LD", "fail", "measured", "FAQPage mainEntity array is empty.", "Populate Question/acceptedAnswer items."),
    );
  }

  // Comparison-page GEO entity coverage
  const isComparison = /(\/vs\b|-vs-|alternative|compare)/i.test(`${input.url} ${input.title ?? ""}`);
  if (!isComparison) {
    findings.push(
      finding(
        "saas-comparison-geo",
        "Comparison-page GEO entity coverage",
        "pass",
        "estimated",
        "URL/title is not a comparison page; comparison GEO entity checks apply on /vs or alternative routes.",
      ),
    );
  } else {
    const hasHeadingStructure = (input.headings?.length ?? 0) >= 2;
    const hasTable = Boolean(input.hasComparisonTable);
    const hasSubstantialBody = (input.bodyText?.trim().split(/\s+/).length ?? 0) >= 120;
    if (hasHeadingStructure && hasTable && hasSubstantialBody) {
      findings.push(
        finding("saas-comparison-geo", "Comparison-page GEO entity coverage", "pass", "measured", "Comparison page includes structured table, headings, and entity copy."),
      );
    } else {
      findings.push(
        finding(
          "saas-comparison-geo",
          "Comparison-page GEO entity coverage",
          "fail",
          "measured",
          "Comparison page lacks one or more GEO signals (structured comparison table, ≥2 headings, or ≥120 words of entity copy).",
          "Add an HTML comparison table, competitor section headings, and a grounded direct-answer block.",
        ),
      );
    }
  }

  // llms.txt readiness
  if (!input.llmsTxt) {
    findings.push(
      finding(
        "saas-llms-txt",
        "llms.txt readiness",
        "unavailable",
        "unavailable",
        "No /llms.txt response supplied; fetch /llms.txt to measure readiness.",
      ),
    );
  } else {
    let llmsUrl = "https://example.com/llms.txt";
    try {
      llmsUrl = new URL("/llms.txt", input.url).toString();
    } catch {
      // fallback URL already set
    }
    const llmsResult = validateLlmsTxt({
      url: llmsUrl,
      statusCode: input.llmsTxt.statusCode,
      text: input.llmsTxt.text,
      error: input.llmsTxt.error,
    });
    if (llmsResult.status === "present" && (llmsResult.score ?? 0) >= 85) {
      findings.push(finding("saas-llms-txt", "llms.txt readiness", "pass", "measured", `llms.txt valid (score ${llmsResult.score}/100).`));
    } else {
      findings.push(
        finding(
          "saas-llms-txt",
          "llms.txt readiness",
          "fail",
          llmsResult.provenance,
          llmsResult.reason ?? `llms.txt status=${llmsResult.status}, score=${llmsResult.score ?? 0}/100.`,
          "Serve /llms.txt as plain Markdown with an H1, '> summary', ## sections, and absolute links.",
        ),
      );
    }
  }

  return finalizeResult("saas", input.url, findings);
}

/* ------------------------------------------------------------------ Pack 4 */

export function auditLocalBusinessPack(input: VerticalPackAuditInput): VerticalPackAuditResult {
  const nodes = flattenJsonLd(input.jsonLdNodes ?? []);
  const findings: VerticalAuditFinding[] = [];

  const localNodes = findNodesByTypes(nodes, ["LocalBusiness", "MedicalClinic", "Dentist", "Physician", "Hospital", "Restaurant"]);
  if (localNodes.length === 0) {
    findings.push(
      finding(
        "local-entity-schema",
        "LocalBusiness / MedicalClinic JSON-LD",
        "fail",
        "measured",
        "No LocalBusiness or MedicalClinic JSON-LD node found.",
        "Publish LocalBusiness or MedicalClinic with name, address, telephone, and geo.",
      ),
    );
  } else {
    const missing = missingFields(localNodes[0]!, ["name", "address", "telephone"]);
    findings.push(
      missing.length > 0
        ? finding(
            "local-entity-schema",
            "LocalBusiness / MedicalClinic JSON-LD",
            "fail",
            "measured",
            `Entity node missing: ${missing.join(", ")}.`,
            "Populate name, address, and telephone in LocalBusiness/MedicalClinic schema.",
          )
        : finding("local-entity-schema", "LocalBusiness / MedicalClinic JSON-LD", "pass", "measured", "LocalBusiness/MedicalClinic entity declares name, address, and telephone."),
    );
  }

  // NAP consistency
  if (!input.renderedNap || localNodes.length === 0) {
    findings.push(
      finding(
        "local-nap-consistency",
        "NAP consistency (DOM vs JSON-LD)",
        "unavailable",
        "unavailable",
        "Supply both rendered DOM NAP and LocalBusiness JSON-LD to compare consistency.",
      ),
    );
  } else {
    const entity = localNodes[0]!;
    const mismatches: string[] = [];
    const schemaName = typeof entity.name === "string" ? normalizeText(entity.name) : "";
    const domName = input.renderedNap.name ? normalizeText(input.renderedNap.name) : "";
    if (domName && schemaName && domName !== schemaName) mismatches.push("name");

    const schemaPhone = typeof entity.telephone === "string" ? normalizePhone(entity.telephone) : "";
    const domPhone = input.renderedNap.telephone ? normalizePhone(input.renderedNap.telephone) : "";
    if (domPhone && schemaPhone && domPhone !== schemaPhone) mismatches.push("telephone");

    const schemaAddr = normalizeText(extractAddressText(entity.address));
    const domAddr = input.renderedNap.address ? normalizeText(input.renderedNap.address) : "";
    if (domAddr && schemaAddr && !schemaAddr.includes(domAddr) && !domAddr.includes(schemaAddr)) {
      mismatches.push("address");
    }

    findings.push(
      mismatches.length > 0
        ? finding(
            "local-nap-consistency",
            "NAP consistency (DOM vs JSON-LD)",
            "fail",
            "measured",
            `Rendered NAP disagrees with JSON-LD on: ${mismatches.join(", ")}.`,
            "Align rendered name, street address, and local phone with JSON-LD.",
          )
        : finding("local-nap-consistency", "NAP consistency (DOM vs JSON-LD)", "pass", "measured", "Rendered NAP matches JSON-LD."),
    );
  }

  // Multi-location hreflang & geo-slug rules
  const alternates = input.hreflangAlternates ?? [];
  let geoSlugError: string | null = null;
  try {
    const parsed = new URL(input.url);
    if (/[A-Z_]/.test(parsed.pathname) && /\/(location|locations|clinic|clinics)\//i.test(parsed.pathname)) {
      geoSlugError = "Geo-slug path contains uppercase characters or underscores instead of lowercase kebab-case.";
    }
  } catch {
    geoSlugError = "Invalid location URL.";
  }

  const hreflangIssues =
    alternates.length > 0
      ? validateHreflangCluster({
          page: { url: input.url, canonical: input.canonicalUrl, alternates },
        })
      : [];

  if (geoSlugError || hreflangIssues.length > 0) {
    findings.push(
      finding(
        "local-hreflang-geoslug",
        "Multi-location hreflang & geo-slug rules",
        "fail",
        "measured",
        [geoSlugError, ...hreflangIssues.map((i) => `${i.code}: ${i.detail}`)].filter(Boolean).join(" "),
        "Use lowercase kebab-case geo-slugs and valid BCP-47 hreflang tags with self-reference.",
      ),
    );
  } else {
    findings.push(
      finding(
        "local-hreflang-geoslug",
        "Multi-location hreflang & geo-slug rules",
        "pass",
        "measured",
        alternates.length > 0 ? "Geo-slug and hreflang alternates pass BCP-47/self-reference checks." : "Geo-slug clean; no hreflang alternates declared.",
      ),
    );
  }

  // Review schema provenance
  const reviews = findNodesByTypes(nodes, ["Review"]);
  if (reviews.length === 0) {
    findings.push(
      finding(
        "local-review-provenance",
        "Review schema provenance",
        "warn",
        "measured",
        "No Review JSON-LD present; publish Review markup only when grounded on-page patient/customer reviews exist.",
      ),
    );
  } else {
    const invalid = reviews.filter((r) => missingFields(r, ["itemReviewed", "author", "reviewRating"]).length > 0);
    findings.push(
      invalid.length > 0
        ? finding(
            "local-review-provenance",
            "Review schema provenance",
            "fail",
            "measured",
            `${invalid.length} Review node(s) missing itemReviewed, author, or reviewRating.`,
            "Attach attributable author, itemReviewed, and reviewRating to every Review node.",
          )
        : finding("local-review-provenance", "Review schema provenance", "pass", "measured", "All Review nodes declare itemReviewed, author, and reviewRating."),
    );
  }

  return finalizeResult("local-business", input.url, findings);
}

/* ------------------------------------------------------------------ Pack 5 */

export function auditPublisherPack(input: VerticalPackAuditInput): VerticalPackAuditResult {
  const nodes = flattenJsonLd(input.jsonLdNodes ?? []);
  const findings: VerticalAuditFinding[] = [];

  findings.push(
    checkSchemaNode(
      "pub-newsarticle-schema",
      "NewsArticle / Article JSON-LD",
      nodes,
      ["NewsArticle", "Article", "BlogPosting"],
      ["headline", "datePublished", "author", "publisher", "image"],
      "Publish NewsArticle or Article with headline, datePublished, author, publisher, and image.",
    ),
  );

  // Author E-E-A-T entity signals
  const personNodes = findNodesByTypes(nodes, ["Person"]);
  const articleNodes = findNodesByTypes(nodes, ["NewsArticle", "Article", "BlogPosting"]);
  const inlineAuthor = articleNodes.map((a) => asRecord(a.author)).find((p): p is Record<string, unknown> => p !== null);
  const authorNode = personNodes[0] ?? inlineAuthor ?? null;

  if (!authorNode) {
    findings.push(
      finding(
        "pub-author-eeat",
        "Author Person E-E-A-T entity signals",
        "fail",
        "measured",
        "No Person author entity found in JSON-LD.",
        "Add a Person author node with name, author bio url, and sameAs/jobTitle E-E-A-T links.",
      ),
    );
  } else {
    const hasIdentity = hasField(authorNode, "name") && hasField(authorNode, "url");
    const hasSignal = hasField(authorNode, "sameAs") || hasField(authorNode, "jobTitle") || hasField(authorNode, "worksFor");
    findings.push(
      hasIdentity && hasSignal
        ? finding("pub-author-eeat", "Author Person E-E-A-T entity signals", "pass", "measured", "Author Person includes name, bio url, and E-E-A-T credentials (sameAs/jobTitle/worksFor).")
        : finding(
            "pub-author-eeat",
            "Author Person E-E-A-T entity signals",
            "fail",
            "measured",
            "Author Person lacks bio url and/or E-E-A-T properties (sameAs, jobTitle, worksFor).",
            "Add live author bio url and sameAs / jobTitle signals to the Person node.",
          ),
    );
  }

  // max-image-preview:large check
  const robotsMeta = (input.robotsMeta ?? "").toLowerCase();
  findings.push(
    robotsMeta.includes("max-image-preview:large")
      ? finding("pub-max-image-preview", "max-image-preview:large directive", "pass", "measured", "Robots meta includes max-image-preview:large.")
      : finding(
          "pub-max-image-preview",
          "max-image-preview:large directive",
          "fail",
          "measured",
          "Missing max-image-preview:large in robots meta tag.",
          'Add <meta name="robots" content="max-image-preview:large" /> for Google Discover & Top Stories.',
        ),
  );

  // AI crawler policy checks
  if (!input.robotsTxt) {
    findings.push(
      finding(
        "pub-ai-crawlers",
        "AI crawler policy checks",
        "unavailable",
        "unavailable",
        "No /robots.txt supplied; fetch /robots.txt to inspect GPTBot, ClaudeBot, PerplexityBot, and Google-Extended rules.",
      ),
    );
  } else {
    let robotsUrl = "https://example.com/robots.txt";
    try {
      robotsUrl = new URL("/robots.txt", input.url).toString();
    } catch {
      // fallback URL
    }
    const crawlerReport = checkAiCrawlers({
      robotsUrl,
      statusCode: input.robotsTxt.statusCode,
      text: input.robotsTxt.text,
      error: input.robotsTxt.error,
    });
    if (crawlerReport.status === "unavailable") {
      findings.push(finding("pub-ai-crawlers", "AI crawler policy checks", "unavailable", "unavailable", crawlerReport.reason ?? "robots.txt unavailable."));
    } else if (crawlerReport.unmentionedBots.length === crawlerReport.bots.length) {
      findings.push(
        finding(
          "pub-ai-crawlers",
          "AI crawler policy checks",
          "warn",
          crawlerReport.provenance,
          "robots.txt does not explicitly mention tracked AI bots (policy left implicit).",
        ),
      );
    } else {
      findings.push(
        finding(
          "pub-ai-crawlers",
          "AI crawler policy checks",
          "pass",
          crawlerReport.provenance,
          `Explicit AI crawler policy: allowed=[${crawlerReport.allowedBots.join(", ") || "none"}], blocked=[${crawlerReport.blockedBots.join(", ") || "none"}].`,
        ),
      );
    }
  }

  return finalizeResult("publisher", input.url, findings);
}

/* ------------------------------------------------------------------ Pack 6 */

export function auditRealEstatePack(input: VerticalPackAuditInput): VerticalPackAuditResult {
  const nodes = flattenJsonLd(input.jsonLdNodes ?? []);
  const findings: VerticalAuditFinding[] = [];

  findings.push(
    checkSchemaNode(
      "re-listing-schema",
      "RealEstateListing JSON-LD",
      nodes,
      ["RealEstateListing"],
      ["name", "url", "datePosted", "offers"],
      "Publish RealEstateListing JSON-LD with name, url, datePosted, and offers.",
    ),
  );

  findings.push(
    checkSchemaNode(
      "re-place-schema",
      "Place & location JSON-LD",
      nodes,
      ["Place", "Residence", "Apartment", "SingleFamilyResidence", "House"],
      ["name", "address", "geo"],
      "Include Place/Residence JSON-LD with name, address, and geo coordinates.",
    ),
  );

  // Faceted search crawl-budget rules
  let facetIssue: string | null = null;
  try {
    const parsed = new URL(input.url);
    const facetKeys = ["beds", "baths", "min_price", "max_price", "sqft", "sort", "view", "property_type"];
    const activeFacets = facetKeys.filter((k) => parsed.searchParams.has(k));
    const robotsMeta = (input.robotsMeta ?? "").toLowerCase();
    const canonical = input.canonicalUrl?.trim() ?? "";

    if (activeFacets.length >= 2) {
      const noindex = robotsMeta.includes("noindex");
      let canonicalStripsFacets = false;
      if (canonical) {
        const parsedCan = new URL(canonical, input.url);
        canonicalStripsFacets = facetKeys.every((k) => !parsedCan.searchParams.has(k));
      }
      if (!noindex && !canonicalStripsFacets) {
        facetIssue = `Multi-facet search URL (${activeFacets.join(", ")}) is neither noindexed nor canonicalised to the clean hub.`;
      }
    }
  } catch {
    facetIssue = "Invalid URL format prevented faceted search check.";
  }

  findings.push(
    facetIssue
      ? finding(
          "re-faceted-crawl",
          "Faceted search crawl-budget rules",
          "fail",
          "measured",
          facetIssue,
          "Add noindex or canonicalise multi-parameter filter URLs back to the parent city/neighborhood page.",
        )
      : finding("re-faceted-crawl", "Faceted search crawl-budget rules", "pass", "measured", "Faceted search crawl budget rules satisfied."),
  );

  // Expired-listing handling
  const body = (input.bodyText ?? "").toLowerCase();
  const isExpiredCopy = /\b(off market|listing expired|no longer available|recently sold|property sold)\b/.test(body);
  const offers = collectNestedOffers(nodes);
  const schemaInStock = offers.some((o) => /instock/i.test(String(o.availability ?? "")));
  const httpGone = input.httpStatus === 404 || input.httpStatus === 410;
  const schemaMarkedClosed = offers.some((o) => /soldout|discontinued|outofstock/i.test(String(o.availability ?? "")));

  if (isExpiredCopy && !httpGone && (schemaInStock || !schemaMarkedClosed)) {
    findings.push(
      finding(
        "re-expired-listing",
        "Expired-listing handling",
        "fail",
        "measured",
        "Expired/sold listing serves HTTP 200 without marking Offer.availability as SoldOut/Discontinued.",
        "Return HTTP 410/404 for removed listings or update Offer.availability to SoldOut/Discontinued.",
      ),
    );
  } else {
    findings.push(
      finding("re-expired-listing", "Expired-listing handling", "pass", "measured", "Listing availability and HTTP lifecycle state are consistent."),
    );
  }

  return finalizeResult("real-estate", input.url, findings);
}

function finalizeResult(
  packId: VerticalAuditPackId,
  url: string,
  findings: VerticalAuditFinding[],
): VerticalPackAuditResult {
  return {
    packId,
    url,
    findings,
    summary: {
      passed: findings.filter((f) => f.status === "pass").length,
      failed: findings.filter((f) => f.status === "fail").length,
      warnings: findings.filter((f) => f.status === "warn").length,
      unavailable: findings.filter((f) => f.status === "unavailable").length,
    },
  };
}

export function runVerticalPackAudit(
  packId: VerticalAuditPackId,
  input: VerticalPackAuditInput,
): VerticalPackAuditResult {
  switch (packId) {
    case "ecommerce":
      return auditEcommercePack(input);
    case "saas":
      return auditSaasPack(input);
    case "local-business":
      return auditLocalBusinessPack(input);
    case "publisher":
      return auditPublisherPack(input);
    case "real-estate":
      return auditRealEstatePack(input);
  }
}
