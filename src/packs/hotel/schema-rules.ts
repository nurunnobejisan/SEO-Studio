/**
 * Hotel pack — contextual JSON-LD requirements (docs/TASKS.md Task 2.2).
 *
 * Declarative rules layered on top of the runtime ruleset in `rules/hotel/`.
 * Each rule names the page types where it applies so a requirement can fire
 * on `home`/`location` without penalising an `article`. `rationale` is
 * surfaced verbatim in audit output — write it for the operator who has to
 * act on it.
 *
 * The Offer-parent and CollectionPage clauses mirror
 * `rules/universal/schema-context.ts` (Task 3.3) in pack form, so the pack
 * can recommend the same fix the rules engine enforces.
 */
import type { PackSchemaRule } from "../types";

export const HOTEL_SCHEMA_RULES: PackSchemaRule[] = [
  // Google Search Central Local Business docs (https://developers.google.com/search/docs/appearance/structured-data/local-business)
  // & Carousels (Beta) for EEA/TR/ZA aggregator lists (https://developers.google.com/search/docs/appearance/structured-data/carousels-beta)
  // Note: Google Search has no global standalone Hotel rich result on single-property brand sites.
  {
    jsonLdType: "Hotel",
    pageTypes: ["home", "location", "booking"],
    required: ["name", "address", "telephone", "url"],
    recommended: ["starRating", "amenityFeature", "priceRange", "geo"],
    rationale:
      "Google Search has no standalone global Hotel rich result on single-property sites, so Hotel/LocalBusiness markup reinforces lodging entity understanding, NAP grounding, and eligibility on supported aggregator carousels (EEA/TR/ZA).",
  },
  // Schema.org Offer & Lodging (https://schema.org/Offer, https://schema.org/Hotel)
  // Google Search Central Product / Offer docs (https://developers.google.com/search/docs/appearance/structured-data/product)
  {
    jsonLdType: "Offer",
    pageTypes: ["booking", "product"],
    required: ["priceCurrency", "price", "url", "itemOffered"],
    recommended: ["availability", "validFrom"],
    rationale:
      "A standalone Offer lacks lodging context — attach itemOffered to a parent Hotel or Product entity so crawlers and validators associate pricing cleanly.",
  },
  // Google Search Central FAQPage docs (https://developers.google.com/search/docs/appearance/structured-data/faqpage)
  // Note: FAQ rich results are restricted to authoritative government/health sites (deprecated broadly since Aug 2023 / retired by May 2026).
  {
    jsonLdType: "FAQPage",
    pageTypes: ["article", "other"],
    required: ["mainEntity"],
    recommended: [],
    rationale:
      "Google no longer grants general FAQ accordion rich results on commercial hotel sites; keep FAQPage only with real Question/mainEntity pairs for machine readability and AI answer clarity, or omit empty shells.",
  },
  // Google Search Central Breadcrumb docs (https://developers.google.com/search/docs/appearance/structured-data/breadcrumb)
  {
    jsonLdType: "BreadcrumbList",
    pageTypes: ["category", "location"],
    required: ["itemListElement"],
    recommended: ["position"],
    rationale:
      "BreadcrumbList with valid itemListElement hierarchy clarifies site taxonomy for crawlers and supports Google Search breadcrumb trail display.",
  },
  // Google Search Central Review Snippet docs (https://developers.google.com/search/docs/appearance/structured-data/review-snippet)
  // Google disallows self-serving first-party reviews on LocalBusiness/Organization sites for review snippet stars.
  {
    jsonLdType: "AggregateRating",
    pageTypes: ["home", "product"],
    required: ["ratingValue", "reviewCount"],
    recommended: ["bestRating"],
    rationale:
      "Publish AggregateRating only from genuine review data, and note that Google disallows review-snippet stars for self-serving first-party reviews on LocalBusiness/Organization sites.",
  },
];
