import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_PACKS } from "../src/packs/all";
import { HOTEL_CHECKLIST } from "../src/packs/hotel";
import { HOTEL_SCHEMA_RULES } from "../src/packs/hotel/schema-rules";
import {
  HOTEL_BOOKING_FLOW_LOCAL_SEO_TEMPLATE,
  TEMPLATES_DATA,
  getBookingFlowTemplate,
} from "../src/packs/hotel/templates";

const readTemplate = (relative: string): string =>
  readFileSync(path.join(process.cwd(), relative), "utf8");

const DEFAULT_SLUGS = [
  "core-web-vitals-audit",
  "javascript-rendering-hydration",
  "hotel-landing-page-brief",
  "keyword-cannibalization-matrix",
  "gbp-multi-property-optimization",
  "unap-local-citation-audit",
  "dynamic-location-landing-pages",
  "hotel-amenities-matrix-blueprint",
  "destination-pr-pitch-kit",
  "unlinked-brand-mention-reclamation",
  "generative-engine-optimization-playbook",
  "faq-structured-entity-framework",
];

const DEFAULT_HOTEL_CHECKLIST_IDS = [
  "cwv-1",
  "cwv-2",
  "js-1",
  "js-2",
  "op-1",
  "op-2",
  "can-1",
  "gbp-1",
  "nap-1",
  "nap-2",
  "prog-1",
  "prog-2",
  "amen-1",
  "pr-1",
  "rec-1",
  "geo-1",
  "geo-2",
  "faq-1",
  "faq-2",
];

interface ExpectedPack {
  checklist: string[];
  schema: Array<{ type: string; pageTypes: string[] }>;
}

const NON_HOTEL_PACKS: Record<string, ExpectedPack> = {
  ecommerce: {
    checklist: [
      "ecommerce-product-jsonld",
      "ecommerce-offer-price-sync",
      "ecommerce-collection-itemlist",
      "ecommerce-breadcrumb-parity",
      "ecommerce-review-genuineness",
      "ecommerce-shipping-returns-faq",
      "ecommerce-variant-canonicals",
      "ecommerce-brand-entity",
      "ecommerce-offer-feed-parity",
    ],
    schema: [
      { type: "Product", pageTypes: ["product", "category"] },
      { type: "Offer", pageTypes: ["product", "category"] },
      { type: "Brand", pageTypes: ["home", "product", "category"] },
      { type: "CollectionPage", pageTypes: ["category"] },
      { type: "Review", pageTypes: ["product", "article"] },
      { type: "BreadcrumbList", pageTypes: ["category", "product", "other"] },
    ],
  },
  "local-business": {
    checklist: [
      "local-business-nap-consistency",
      "local-business-localbusiness-schema",
      "local-business-service-area-pages",
      "local-business-gbp-alignment",
      "local-business-citation-hygiene",
      "local-business-review-schema",
      "local-business-geo-and-directions",
      "local-business-emergency-landing",
      "local-business-faq-answers",
    ],
    schema: [
      { type: "LocalBusiness", pageTypes: ["home", "location", "contact"] },
      { type: "Service", pageTypes: ["home", "location", "other"] },
      { type: "OpeningHoursSpecification", pageTypes: ["contact", "location"] },
      { type: "FAQPage", pageTypes: ["article", "other", "contact"] },
      { type: "Review", pageTypes: ["other", "home"] },
      { type: "GeoCoordinates", pageTypes: ["location", "contact"] },
    ],
  },
  saas: {
    checklist: [
      "saas-softwareapplication-jsonld",
      "saas-pricing-page-consistency",
      "saas-docs-indexability",
      "saas-faq-structured-answers",
      "saas-integration-directory",
      "saas-geo-answer-blocks",
      "saas-comparison-cannibalisation",
      "saas-review-schema-governance",
    ],
    schema: [
      { type: "SoftwareApplication", pageTypes: ["home", "product"] },
      { type: "FAQPage", pageTypes: ["product", "article", "other"] },
      { type: "Article", pageTypes: ["article"] },
      { type: "HowTo", pageTypes: ["article", "other", "product"] },
      { type: "Review", pageTypes: ["product", "other"] },
      { type: "BreadcrumbList", pageTypes: ["category", "product", "article"] },
    ],
  },
  publisher: {
    checklist: [
      "publisher-article-jsonld",
      "publisher-byline-authorship",
      "publisher-paywall-indexability",
      "publisher-date-freshness",
      "publisher-breadcrumb-parity",
      "publisher-syndication-canonicals",
      "publisher-faq-citability",
      "publisher-liveblog-updates",
    ],
    schema: [
      { type: "NewsArticle", pageTypes: ["article"] },
      { type: "Article", pageTypes: ["article", "other"] },
      { type: "BlogPosting", pageTypes: ["article"] },
      { type: "Person", pageTypes: ["other", "home"] },
      { type: "FAQPage", pageTypes: ["article", "other"] },
      { type: "BreadcrumbList", pageTypes: ["article", "category"] },
    ],
  },
  finance: {
    checklist: [
      "finance-disclosure-accuracy",
      "finance-product-schema",
      "finance-no-outcome-claims",
      "finance-ymlyl-authorship",
      "finance-faq-markup",
      "finance-generative-citation",
      "finance-canonical-rate-pages",
      "finance-breadcrumb-schema",
    ],
    schema: [
      { type: "FinancialProduct", pageTypes: ["product", "home"] },
      { type: "Loan", pageTypes: ["product"] },
      { type: "CreditCard", pageTypes: ["product"] },
      { type: "FAQPage", pageTypes: ["article", "other", "contact"] },
      { type: "Article", pageTypes: ["article"] },
      { type: "BreadcrumbList", pageTypes: ["product", "category", "article"] },
    ],
  },
};

describe("issue #26 — opt-in hotel booking-flow / local SEO template", () => {
  it("leaves the default template catalog and derived hotel checklist unchanged", () => {
    expect(TEMPLATES_DATA.map((template) => template.slug)).toEqual(DEFAULT_SLUGS);
    expect(TEMPLATES_DATA.some((t) => t.slug === "booking-flow-local-seo-audit")).toBe(false);
    expect(HOTEL_CHECKLIST.map((item) => item.id)).toEqual(DEFAULT_HOTEL_CHECKLIST_IDS);
  });

  it("exposes the opt-in template through the existing accessor", () => {
    const template = getBookingFlowTemplate();
    expect(template).toBe(HOTEL_BOOKING_FLOW_LOCAL_SEO_TEMPLATE);
    expect(template.category).toBe("Local SEO & GBP Checklists");
    expect(template.categorySlug).toBe("local-seo");
    expect(Object.keys(template.defaultVariables)).toEqual(
      Object.keys(TEMPLATES_DATA[0].defaultVariables)
    );
    expect(template.defaultVariables.targetUrl).toBe("[Target URL]");
    expect(template.relatedTemplateSlugs.every((slug) => DEFAULT_SLUGS.includes(slug))).toBe(true);
  });

  it("covers booking flow, NAP and Hotel/Room/LodgingBusiness schema", () => {
    const template = getBookingFlowTemplate();
    const ids = template.checklist.map((item) => item.id);

    expect(ids).toContain("booking-flow-widget-reachable");
    expect(ids).toContain("booking-flow-terms-grounded");
    expect(ids).toContain("booking-flow-nap-consistency");
    expect(ids).toContain("booking-flow-local-citations");
    expect(ids).toContain("booking-flow-schema-hotel");
    expect(ids).toContain("booking-flow-schema-offer");
    expect(ids).toContain("booking-flow-schema-lodgingbusiness");
    expect(ids).toContain("booking-flow-schema-hotelroom");
    expect(template.contentMarkdown).toContain("Hotel / LodgingBusiness");
    expect(template.contentMarkdown).toContain("HotelRoom");

    // Schema rows are derived from the same rules the registered pack exposes.
    const derived = HOTEL_SCHEMA_RULES.filter((rule) =>
      ["Hotel", "Offer"].includes(rule.jsonLdType)
    );
    for (const rule of derived) {
      const row = template.checklist.find(
        (item) => item.id === `booking-flow-schema-${rule.jsonLdType.toLowerCase()}`
      );
      expect(row?.description).toContain(rule.required.join(", "));
      expect(row?.description).toContain(rule.rationale);
    }

    // No Critical items means the derived default checklist cannot change.
    expect(template.checklist.every((item) => item.priority !== "Critical")).toBe(true);
  });

  it("keeps all five non-hotel packs byte-for-byte stable", () => {
    const nonHotel = ALL_PACKS.filter((pack) => pack.id !== "hotel");
    expect(nonHotel.map((pack) => pack.id)).toEqual(Object.keys(NON_HOTEL_PACKS));
    for (const pack of nonHotel) {
      const expected = NON_HOTEL_PACKS[pack.id];
      expect(expected, `snapshot for ${pack.id}`).toBeDefined();
      if (!expected) continue;
      expect(pack.checklist.map((item) => item.id), pack.id).toEqual(expected.checklist);
      expect(
        pack.schemaRules.map((rule) => ({ type: rule.jsonLdType, pageTypes: rule.pageTypes })),
        pack.id
      ).toEqual(expected.schema);
    }
  });

  it("removes the flagged unsubstantiated brand-policy claims without adding new figures", () => {
    const guarded: Record<string, string[]> = {
      "templates/direct-booking-ota-displacement.md": [
        "extra 25% discount",
        "5,000 bonus points",
        "save up to 10%",
        "discount it by 25%",
        "Best Rate Guarantee",
        "Guaranteed Lowest Rate",
        "up to 20%",
        "Flexible 24-Hour Cancellation",
        "24-hour cancellation privileges",
      ],
      "templates/hotel-geo-ai-visibility.md": [
        "Best Rate Guarantee",
        "guaranteed lowest room rates",
        "flexible 24-hour cancellation privileges",
      ],
      "templates/hotel-gbp-unap-audit.md": [
        "100% Policy-Safe",
        "guaranteed lowest rate",
      ],
    };

    for (const [file, phrases] of Object.entries(guarded)) {
      const text = readTemplate(file);
      for (const phrase of phrases) {
        expect(text, `${file} must not assert "${phrase}"`).not.toContain(phrase);
      }
    }

    expect(readTemplate("templates/hotel-gbp-unap-audit.md")).toContain(
      "verify against current Google and brand policy"
    );
    expect(readTemplate("templates/direct-booking-ota-displacement.md")).toContain(
      "Verify the exact offer on the booking page"
    );
    expect(readTemplate("templates/hotel-geo-ai-visibility.md")).toContain(
      "do not assert a rate guarantee"
    );
  });
});
