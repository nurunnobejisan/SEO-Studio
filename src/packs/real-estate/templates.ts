import type { SeoTemplate } from "../hotel/templates";
import { buildOptInAuditTemplate } from "../opt-in-template-helper";
import { REAL_ESTATE_SCHEMA_RULES } from "./schema-rules";

export const REAL_ESTATE_LISTINGS_AUDIT_TEMPLATE: SeoTemplate = buildOptInAuditTemplate({
  id: "real-estate-listings-audit",
  slug: "real-estate-listings-audit",
  categorySlug: "technical-seo",
  category: "Technical SEO Audits",
  title: "Real Estate & Listings Schema, Faceted Crawl & Expiry Audit",
  metaTitle: "RealEstateListing Place Faceted Crawl Expired Listing Audit",
  metaDescription:
    "Opt-in operator checklist for RealEstateListing and Place JSON-LD, faceted search crawl-budget rules, and expired-listing handling.",
  directAnswer:
    "Use this opt-in checklist to verify RealEstateListing and Place structured data, prevent faceted search crawl-budget waste, and handle sold or expired listings cleanly without soft-404 traps.",
  difficulty: "Intermediate",
  estimatedTime: "45–60 minutes",
  schemaType: "RealEstateListing",
  checklistPrefix: "real-estate-audit",
  schemaRules: REAL_ESTATE_SCHEMA_RULES,
  schemaRuleTypes: ["RealEstateListing", "Place", "Offer", "BreadcrumbList"],
  extraChecklist: [
    {
      id: "real-estate-audit-faceted-crawl",
      task: "Enforce faceted search crawl-budget rules",
      description:
        "Ensure multi-parameter filter combinations (?beds=, ?baths=, ?min_price=, ?max_price=, ?sort=, ?view=) canonicalise to the clean city/neighborhood hub or carry noindex, preventing crawler traps.",
      priority: "High",
    },
    {
      id: "real-estate-audit-expired-listings",
      task: "Handle expired, sold, and off-market listings cleanly",
      description:
        "When a property is sold or expired, return HTTP 410/404 (or mark Offer.availability=SoldOut/Discontinued with an explicit validThrough/unavailable_after directive) instead of keeping stale InStock status or soft-404ing.",
      priority: "High",
    },
  ],
  commonMistakes: [
    {
      mistake: "Allowing infinite filter permutations (?beds=3&baths=2&sort=price_asc) to be indexed",
      impact: "Exhausts crawl budget across millions of near-duplicate search pages.",
      remediation: "Disallow or noindex multi-facet combinations and keep only curated neighborhood landing pages indexable.",
    },
    {
      mistake: "Returning HTTP 200 with 'Listing not found' or keeping Offer.availability=InStock after sale",
      impact: "Produces soft-404s and stale price snippets in search and AI answers.",
      remediation: "Return HTTP 410 for removed listings or update schema availability and visible status atomically.",
    },
  ],
  kpiBenchmarks: [
    {
      metric: "Faceted URL canonical/noindex coverage",
      target: "100% of multi-param filter URLs canonicalised or noindexed",
      timeframe: "Per audit",
    },
    {
      metric: "Expired listing accuracy",
      target: "0 sold/expired listings emitting InStock Offer schema or soft-404 200s",
      timeframe: "Per audit",
    },
  ],
  contentMarkdown: `# Real Estate & Listings Audit — [Brand Name]

## Structured Data (RealEstateListing & Place)
- [ ] RealEstateListing on [Target URL]: name, url, datePosted, offers.
- [ ] Place & PostalAddress / GeoCoordinates: streetAddress, addressLocality, latitude, longitude.

## Faceted Search Crawl Budget
- [ ] Multi-facet filter/sort query URLs canonicalise to the neighborhood hub or carry noindex.
- [ ] Curated city/neighborhood category pages use clean slugs and BreadcrumbList.

## Expired-Listing Handling
- [ ] Sold/off-market listings return 410/404 or explicitly mark SoldOut/Discontinued with unavailable_after.`,
});

export function getRealEstateAuditTemplate(): SeoTemplate {
  return REAL_ESTATE_LISTINGS_AUDIT_TEMPLATE;
}
