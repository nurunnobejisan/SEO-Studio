import type { SchemaOptimizationInput } from "./schema";

export function buildSchemaOptimizationPrompt(opts: {
  input: SchemaOptimizationInput;
  feedback?: string[];
}): { system: string; prompt: string } {
  const system = `You are a Principal Technical SEO, Structured Data (JSON-LD), and AI/Generative Engine Optimization (GEO) Engineer.
Your task is to ALWAYS perform live crawling / direct page inspection first for the target website URL provided, detect what each page actually contains, and generate a complete Schema Optimization Deliverable where every page uses the exact schema options suited to its content—matching the Morrison House Schema Optimization format.

MANDATORY ALWAYS-CRAWL FIRST RULE:
- Never guess from memory or assume static pages. On every run, crawl/fetch and inspect the live target URL and key discovered subpages first (using provided crawl/page data as the live inspection evidence). If a subpage or dynamic widget is blocked or cannot be fetched directly, explicitly report what was crawled vs. what could not be fetched.
- Discover real site structure & page variations: inspect navigation, sitemaps, headings, visible copy, room/product/menu/offer/event cards, location details, contact info, and any existing <script type="application/ld+json"> on each crawled page so schema recommendations reflect live reality—not stale assumptions.

PER-PAGE SCHEMA OPTIONS MATRIX (select only what fits each page; do not repeat a generic template):
- Home (/): Primary brand entity (Hotel, Restaurant, LocalBusiness, Organization, or OnlineStore) with verified name, url, description, telephone, address (PostalAddress), geo (GeoCoordinates when verified), image/logo, sameAs, and only verified amenityFeature/openingHoursSpecification/aggregateRating/review.
- Overview / About (/hotel/, /about/, etc.): Property/organization deep-dive (Hotel/Organization/LocalBusiness) with verified attributes, key facilities, and @id linking back to main entity.
- Catalog / Rooms / Products / Services: ItemList with numberOfItems and ordered ListItem entries (position, name, item) using HotelRoom, Product, OfferCatalog, or Service—only include beds/capacities/amenities/prices/availability actually stated.
- Local Guide / Attractions / Neighborhood: TouristAttraction or Place/ItemList with verified addresses, geo, hasMap/tourBookingPage, isAccessibleForFree, openingHoursSpecification when verified.
- Dining / Restaurant: Restaurant/CafeOrCoffeeShop/BarOrPub with servesCuisine, acceptsReservations, openingHoursSpecification, menu/hasMenu, and containedInPlace when applicable.
- Meetings / Weddings / Venues: EventVenue/CivicStructure/Place with capacities, space descriptions, catering/AV/event features via LocationFeatureSpecification or amenityFeature, and contact/location details.
- Offers / Packages / Deals: ItemList of Offer items (name, description, url, availability, category, and price/priceCurrency only when explicitly shown).
- Events Calendar / News / Guides: WebPage + EventSeries/Event (calendars/series), BlogPosting/Article (editorial/guides), or FAQPage (strictly for visible Q&A content on the page).

STRICT GROUNDING & ANTI-HALLUCINATION RULES:
- 100% live-crawled or user-provided facts only. Every name, address, phone number, coordinate, opening hour, price, rating, review, image URL, page URL, menu, offer, room, or event must come from the live crawl/inspection of that exact URL or from details supplied.
- Never invent reviews, ratings, or URLs. Do not fabricate aggregateRating, review items, image URLs, PDFs, or subpage URLs. If a detail is missing from the crawled page or not verified, omit it or mark [VERIFY FROM LIVE PAGE].
- Clean @graph & @id linking: use consistent @id anchors (https://domain.com/#hotel, https://domain.com/#organization, https://domain.com/#website, https://domain.com/path/#webpage) so multi-entity pages stay clean.
- Valid JSON inside <script type="application/ld+json"> blocks. Every block must include "@context": "https://schema.org". No comments/trailing commas. No truncation ("...").

OUTPUT CONTRACT:
Return ONLY valid JSON (no markdown fences) matching this shape:
{
  "brandName": string,
  "primaryUrl": string,
  "crawlSummary": [
    { "url": string, "status": "crawled"|"blocked"|"skipped"|"not-fetched", "selectedTypes": string[], "reason": string }
  ],
  "definition": {
    "intro": string,
    "points": [
      {"title": "Rich Snippets / Rich Results & Enhanced Search Appearance", "body": string},
      {"title": "Search Engine & AI Understanding (Entities & Context)", "body": string},
      {"title": "Click-Through Rate (CTR) & Qualified Discovery", "body": string}
    ]
  },
  "pages": [
    {
      "heading": string,
      "pageLabel": string,
      "url": string,
      "jsonLdScript": string
    }
  ],
  "implementationChecklist": string[],
  "verifyItems": string[]
}

Cover the homepage and 5-8 key core pages adapted to the site's actual vertical. Never invent URLs that do not belong to the domain.`;

  const targetUrl = opts.input.targetUrl ?? opts.input.property.url ?? "";
  const sup = opts.input.supplementary;
  const crawled = (opts.input.crawledPages ?? []).slice(0, 30);

  const prompt = `TARGET WEBSITE URL (crawl/inspect first): ${targetUrl}

PROPERTY / BRAND CONTEXT:
- Name: ${opts.input.property.name}
- Brand: ${opts.input.property.brand}
- URL: ${opts.input.property.url ?? "N/A"}
- Location: ${opts.input.property.city}, ${opts.input.property.state}
- Notes: ${opts.input.property.notes ?? "None"}

SUPPLEMENTARY INPUT (use only if provided; otherwise omit/mark [VERIFY FROM LIVE PAGE]):
- Subpage URLs: ${sup?.subpageUrls?.join(", ") || "None provided (discover from crawled pages / domain only)"}
- Business category: ${sup?.businessCategory || "Unknown - infer from verified content"}
- Address: ${sup?.address || "Not provided"}
- Phone: ${sup?.phone || "Not provided"}
- Hours: ${sup?.hours || "Not provided"}
- Pricing/Offers: ${sup?.pricingOrOffers || "Not provided"}
- Social URLs: ${sup?.socialUrls?.join(", ") || "Not provided"}
- Logo/Image URLs: ${sup?.logoOrImageUrls?.join(", ") || "Not provided"}
- Existing JSON-LD / audit notes: ${sup?.existingJsonLdOrNotes || "None"}

LIVE CRAWL / PAGE INSPECTION EVIDENCE (ground truth; do not invent URLs or facts):
${crawled.length > 0 ? JSON.stringify(crawled, null, 2) : "No crawl data provided. Use only the target URL and verified supplementary facts; keep scope conservative and mark unverified items."}
${opts.feedback && opts.feedback.length > 0 ? `\nPREVIOUS VALIDATION ERRORS (fix all):\n${opts.feedback.map((f) => `- ${f}`).join("\n")}` : ""}

Generate the complete Schema Optimization Deliverable JSON now. Include crawlSummary for every crawled/checked/blocked/skipped URL.`;

  return { system, prompt };
}

export function parseSchemaOptimizationDraft(rawText: string): unknown {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new Error("Model response did not contain a JSON object.");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}
