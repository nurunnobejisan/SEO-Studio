/**
 * Real Estate & Listings pack (Pack #6 parity — docs/PACKS.md).
 *
 * Uses the same Pack interface and Zod-validated KeywordStrategyMatrix as
 * Packs #1-#5 while preserving ALL_PACKS/PACK_CATALOG snapshot stability.
 */
import { GENERIC_BRAND_GUARDRAILS } from "../generic-guardrails";
import type { PackMeta } from "../catalog";
import { getPack, registerPack } from "../index";
import type { ChecklistItem, Pack } from "../types";
import { validateKeywordMatrix } from "../../schemas/validation";
import { REAL_ESTATE_SCHEMA_RULES } from "./schema-rules";
import keywordsJson from "./keywords.json";

export const REAL_ESTATE_PACK_META: PackMeta = {
  id: "real-estate",
  name: "Real Estate & Listings",
  description:
    "RealEstateListing and Place structured data, faceted search crawl-budget rules, and expired-listing handling for property portals.",
  pageTypes: ["home", "product", "category", "location", "contact"],
  scoringWeights: { onPage: 0.35, schema: 0.35, geoAi: 0.3 },
  signals: {
    schemaTypes: ["realestatelisting", "place", "residence", "apartment", "singlefamilyresidence"],
    urlPatterns: ["listings", "property", "homes-for-sale", "apartments", "real-estate", "mls"],
    keywords: ["for sale", "for rent", "bedrooms", "bathrooms", "sqft", "open house", "mls"],
  },
};

export const REAL_ESTATE_CHECKLIST: ChecklistItem[] = [
  {
    id: "real-estate-listing-schema",
    task: "Validate RealEstateListing and Place JSON-LD on every property page",
    description:
      "Confirm each listing page publishes RealEstateListing (name, url, datePosted, offers) linked to Place with PostalAddress and GeoCoordinates.",
    priority: "Critical",
  },
  {
    id: "real-estate-faceted-crawl-budget",
    task: "Prevent faceted search crawl-budget traps",
    description:
      "Audit filter/sort combinations (?beds=, ?baths=, ?min_price=, ?sort=) so multi-parameter URLs canonicalise to the parent neighborhood hub or emit noindex.",
    priority: "Critical",
  },
  {
    id: "real-estate-expired-listings",
    task: "Handle sold and expired listings without soft-404s",
    description:
      "Ensure sold or off-market listings update Offer.availability to SoldOut/Discontinued or return HTTP 410/404 cleanly rather than advertising stale InStock offers.",
    priority: "Critical",
  },
  {
    id: "real-estate-geo-breadcrumbs",
    task: "Align BreadcrumbList with City and Neighborhood taxonomy",
    description:
      "Publish BreadcrumbList trails mirroring City → Neighborhood → Property navigation so AI and search results cite canonical hubs.",
    priority: "High",
  },
  {
    id: "real-estate-local-brokerage-nap",
    task: "Verify brokerage LocalBusiness NAP and agent links",
    description:
      "Match brokerage name, office address, and local phone across listing footers, contact pages, and JSON-LD.",
    priority: "High",
  },
  {
    id: "real-estate-faq-disclosures",
    task: "Mark up HOA, tax, and tour FAQs with FAQPage",
    description:
      "Surface verifiable buyer/renter questions in visible copy and FAQPage JSON-LD without inventing tax rates or mortgage terms.",
    priority: "Medium",
  },
];

function buildRealEstatePack(): Pack {
  const keywordMatrix = validateKeywordMatrix(keywordsJson);
  return {
    id: REAL_ESTATE_PACK_META.id,
    name: REAL_ESTATE_PACK_META.name,
    description: REAL_ESTATE_PACK_META.description,
    pageTypes: REAL_ESTATE_PACK_META.pageTypes,
    scoringWeights: REAL_ESTATE_PACK_META.scoringWeights,
    checklist: REAL_ESTATE_CHECKLIST,
    schemaRules: REAL_ESTATE_SCHEMA_RULES,
    keywordMatrix,
    brandGuardrails: GENERIC_BRAND_GUARDRAILS,
    aiPrompts: [
      {
        id: "real-estate-listing-meta",
        purpose: "metadata",
        system: "Write factual real-estate listing metadata grounded strictly in supplied property attributes.",
        template:
          "Write title and meta description for {{pageUrl}} targeting {{primaryKeyword}} in {{locationNiche}} without fabricating price or square footage.",
      },
    ],
  };
}

export const realEstatePack: Pack = buildRealEstatePack();

if (!getPack(realEstatePack.id)) {
  registerPack(realEstatePack);
}

export default realEstatePack;
