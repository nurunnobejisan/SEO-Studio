/**
 * Real Estate & Listings pack — contextual JSON-LD requirements (docs/PACKS.md).
 *
 * Covers the six JSON-LD types property & listing portals rely on:
 * RealEstateListing, Place, Offer, PostalAddress, GeoCoordinates, and BreadcrumbList.
 */
import type { PackSchemaRule } from "../types";

export const REAL_ESTATE_SCHEMA_RULES: PackSchemaRule[] = [
  {
    jsonLdType: "RealEstateListing",
    pageTypes: ["product", "location"],
    required: ["name", "url", "datePosted", "offers"],
    recommended: ["description", "image", "leaseLength", "mainEntity"],
    rationale:
      "RealEstateListing anchors individual property pages for search and AI citation; without name, url, datePosted and an offers block, listings lose freshness and price context and cannot be distinguished from expired directory stubs.",
  },
  {
    jsonLdType: "Place",
    pageTypes: ["location", "product", "home"],
    required: ["name", "address", "geo"],
    recommended: ["url", "telephone", "amenityFeature", "photo"],
    rationale:
      "Place connects the physical property or neighborhood hub to street-level coordinates; omitting address or geo breaks map pinning and neighborhood-level disambiguation.",
  },
  {
    jsonLdType: "Offer",
    pageTypes: ["product", "location"],
    required: ["priceCurrency", "price", "url", "availability"],
    recommended: ["validThrough", "businessFunction", "seller"],
    rationale:
      "Offer communicates current asking price, currency and availability (InStock vs SoldOut/Discontinued); stale Offer markup on sold or off-market properties causes crawler distrust and user bounce.",
  },
  {
    jsonLdType: "PostalAddress",
    pageTypes: ["location", "product", "contact"],
    required: ["streetAddress", "addressLocality", "addressCountry"],
    recommended: ["addressRegion", "postalCode"],
    rationale:
      "Structured PostalAddress fields allow search and answer engines to match listings to exact cities, neighborhoods and postal zones without guessing ambiguous street abbreviations.",
  },
  {
    jsonLdType: "GeoCoordinates",
    pageTypes: ["location", "product"],
    required: ["latitude", "longitude"],
    recommended: ["elevation"],
    rationale:
      "Exact latitude and longitude pin each listing on map packs and commute-radius queries where street names repeat across metro areas.",
  },
  {
    jsonLdType: "BreadcrumbList",
    pageTypes: ["category", "product", "location"],
    required: ["itemListElement"],
    recommended: ["position", "name", "item"],
    rationale:
      "Real-estate portals depend on deep City → Neighborhood → Property hierarchies; BreadcrumbList keeps category paths legible and reinforces canonical hub pages over faceted URLs.",
  },
];
