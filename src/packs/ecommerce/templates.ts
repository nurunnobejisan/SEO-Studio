import type { SeoTemplate } from "../hotel/templates";
import { buildOptInAuditTemplate } from "../opt-in-template-helper";
import { ECOMMERCE_SCHEMA_RULES } from "./schema-rules";

export const ECOMMERCE_PRODUCT_OFFER_AUDIT_TEMPLATE: SeoTemplate = buildOptInAuditTemplate({
  id: "ecommerce-product-offer-audit",
  slug: "ecommerce-product-offer-audit",
  categorySlug: "technical-seo",
  category: "Technical SEO Audits",
  title: "E-commerce Product, Offer & Variant Canonical Audit",
  metaTitle: "E-commerce Product Offer Variant Canonical Audit",
  metaDescription:
    "Opt-in operator checklist for Product, Offer, AggregateRating, MerchantReturnPolicy, variant canonicals, pagination traps and stock parity.",
  directAnswer:
    "Use this opt-in checklist to verify Product, Offer, AggregateRating and MerchantReturnPolicy markup alongside variant canonicals, pagination hygiene and out-of-stock state alignment on retail pages.",
  difficulty: "Intermediate",
  estimatedTime: "45–60 minutes",
  schemaType: "Product",
  checklistPrefix: "ecommerce-audit",
  schemaRules: ECOMMERCE_SCHEMA_RULES,
  schemaRuleTypes: ["Product", "Offer", "Brand", "CollectionPage"],
  extraChecklist: [
    {
      id: "ecommerce-audit-aggregate-rating",
      task: "Verify AggregateRating provenance on reviewed products",
      description:
        "Ensure AggregateRating carries ratingValue and reviewCount/ratingCount backed by visible on-page customer reviews; omit rather than fabricating ratings.",
      priority: "High",
    },
    {
      id: "ecommerce-audit-return-policy",
      task: "Declare MerchantReturnPolicy in Offer / Organization",
      description:
        "Publish hasMerchantReturnPolicy with applicableCountry, returnPolicyCategory, and merchantReturnDays matching the store's live returns page.",
      priority: "High",
    },
    {
      id: "ecommerce-audit-variant-pagination",
      task: "Prevent variant canonical and pagination traps",
      description:
        "Confirm ?variant=, ?color=, ?size=, and ?sort= URLs canonicalise to the parent PDP/category, while ?page=N collection URLs self-canonicalise instead of collapsing to page 1.",
      priority: "High",
    },
    {
      id: "ecommerce-audit-out-of-stock",
      task: "Align out-of-stock DOM state with Offer.availability",
      description:
        "When visible copy or disabled add-to-cart indicates out-of-stock, emit https://schema.org/OutOfStock (or Discontinued) and keep pages indexable with alternatives rather than soft-404ing.",
      priority: "High",
    },
  ],
  commonMistakes: [
    {
      mistake: "Pointing rel=canonical on ?page=2..N back to ?page=1",
      impact: "Deep catalog products drop out of the crawl graph and index.",
      remediation: "Self-canonicalise paginated collection pages and strip only sort/filter query parameters.",
    },
    {
      mistake: "Emitting Offer.availability=InStock when the PDP says Sold Out",
      impact: "Causes merchant feed disapprovals and broken shopper trust.",
      remediation: "Bind Offer.availability directly to live inventory state.",
    },
  ],
  kpiBenchmarks: [
    {
      metric: "Product + Offer schema validity",
      target: "100% of active PDPs pass Product/Offer/MerchantReturnPolicy checks",
      timeframe: "Per audit",
    },
    {
      metric: "Variant & pagination canonical hygiene",
      target: "0 uncanonicalised filter/sort duplicates and 0 page-1 canonical traps",
      timeframe: "Per audit",
    },
  ],
  contentMarkdown: `# E-commerce Product, Offer & Variant Audit — [Brand Name]

## Structured Data (Product, Offer, AggregateRating, MerchantReturnPolicy)
- [ ] Product on [Target URL]: name, image, brand, sku, offers.
- [ ] Offer: priceCurrency, price, url, availability synced to live DOM.
- [ ] AggregateRating: ratingValue + reviewCount backed by visible reviews only.
- [ ] MerchantReturnPolicy: applicableCountry, returnPolicyCategory, merchantReturnDays.

## Variant Canonicals & Pagination
- [ ] Variant/filter/sort parameters (?variant=, ?color=, ?sort=) canonicalise to the parent URL.
- [ ] Paginated category pages (?page=2+) use self-referencing canonicals.

## Out-of-Stock Handling
- [ ] Out-of-stock SKUs emit OutOfStock/Discontinued and preserve crawlable alternatives.`,
});

export function getEcommerceAuditTemplate(): SeoTemplate {
  return ECOMMERCE_PRODUCT_OFFER_AUDIT_TEMPLATE;
}
