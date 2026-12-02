import { describe, expect, it } from "vitest";
import { validatePack } from "../src/packs/index";
import {
  EXTENDED_PACKS,
  findAnyPack,
  getOptInAuditTemplates,
  runVerticalPackAudit,
} from "../src/packs/vertical-audits";
import { realEstatePack } from "../src/packs/real-estate";

describe("Vertical Packs #2-#6 Parity & Runtime Audits", () => {
  it("validates Pack #6 (real-estate) with 78 illustrative keywords and 6 categories", () => {
    expect(validatePack(realEstatePack)).toEqual([]);
    expect(realEstatePack.keywordMatrix.keywords).toHaveLength(78);
    expect(realEstatePack.keywordMatrix.categories).toHaveLength(6);
    expect(realEstatePack.keywordMatrix.metadata.notes).toContain("not measured search data");
    expect(findAnyPack("real-estate")?.id).toBe("real-estate");
    expect(EXTENDED_PACKS.map((p) => p.id)).toContain("real-estate");
  });

  it("exposes opt-in audit templates for Packs #1-#6", () => {
    const templates = getOptInAuditTemplates();
    expect(Object.keys(templates).sort()).toEqual([
      "ecommerce",
      "hotel",
      "local-business",
      "publisher",
      "real-estate",
      "saas",
    ]);
    for (const template of Object.values(templates)) {
      expect(template.checklist.length).toBeGreaterThanOrEqual(4);
      expect(template.contentMarkdown.length).toBeGreaterThan(50);
    }
  });

  it("Pack #2 (ecommerce): checks Product, Offer, AggregateRating, MerchantReturnPolicy, variant traps & out-of-stock", () => {
    const failResult = runVerticalPackAudit("ecommerce", {
      url: "https://shop.example.com/products/shirt?variant=blue",
      canonicalUrl: "https://shop.example.com/products/shirt?variant=blue",
      bodyText: "This shirt is currently out of stock.",
      jsonLdNodes: [
        {
          "@type": "Product",
          name: "Blue Shirt",
          image: "https://shop.example.com/shirt.jpg",
          brand: { "@type": "Brand", name: "Example" },
          sku: "SHIRT-01",
          offers: {
            "@type": "Offer",
            priceCurrency: "USD",
            price: "29.00",
            url: "https://shop.example.com/products/shirt",
            availability: "https://schema.org/InStock",
          },
        },
      ],
    });
    const byId = Object.fromEntries(failResult.findings.map((f) => [f.id, f]));
    expect(byId["ecom-product-schema"]?.status).toBe("pass");
    expect(byId["ecom-offer-schema"]?.status).toBe("pass");
    expect(byId["ecom-return-policy"]?.status).toBe("fail");
    expect(byId["ecom-variant-pagination"]?.status).toBe("fail");
    expect(byId["ecom-out-of-stock"]?.status).toBe("fail");

    const passResult = runVerticalPackAudit("ecommerce", {
      url: "https://shop.example.com/products/shirt?variant=blue",
      canonicalUrl: "https://shop.example.com/products/shirt",
      bodyText: "Out of stock — check back next week.",
      jsonLdNodes: [
        {
          "@type": "Product",
          name: "Blue Shirt",
          image: "https://shop.example.com/shirt.jpg",
          brand: { "@type": "Brand", name: "Example" },
          sku: "SHIRT-01",
          aggregateRating: { "@type": "AggregateRating", ratingValue: 4.8, reviewCount: 19 },
          offers: {
            "@type": "Offer",
            priceCurrency: "USD",
            price: "29.00",
            url: "https://shop.example.com/products/shirt",
            availability: "https://schema.org/OutOfStock",
            hasMerchantReturnPolicy: {
              "@type": "MerchantReturnPolicy",
              applicableCountry: "US",
              returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
            },
          },
        },
      ],
    });
    expect(passResult.summary.failed).toBe(0);
  });

  it("Pack #3 (saas): checks SoftwareApplication, FAQPage, comparison GEO coverage, and llms.txt", () => {
    const result = runVerticalPackAudit("saas", {
      url: "https://saas.example.com/vs-competitor",
      title: "Acme vs Competitor",
      headings: ["Overview", "Feature Comparison", "Pricing"],
      hasComparisonTable: true,
      bodyText: "word ".repeat(140),
      jsonLdNodes: [
        {
          "@type": "SoftwareApplication",
          name: "Acme Cloud",
          description: "SEO workflow automation.",
          url: "https://saas.example.com",
          applicationCategory: "BusinessApplication",
        },
        {
          "@type": "FAQPage",
          mainEntity: [{ "@type": "Question", name: "SOC2?", acceptedAnswer: { "@type": "Answer", text: "Yes." } }],
        },
      ],
      llmsTxt: {
        statusCode: 200,
        text: "# Acme Cloud\n\n> Workflow platform.\n\n## Docs\n- [API](https://saas.example.com/docs)\n",
      },
    });
    expect(result.summary.failed).toBe(0);
    expect(result.summary.passed).toBe(4);
  });

  it("Pack #4 (local-business): checks MedicalClinic NAP consistency, geo-slugs/hreflang & review provenance", () => {
    const result = runVerticalPackAudit("local-business", {
      url: "https://clinic.example.com/locations/dhaka-north",
      canonicalUrl: "https://clinic.example.com/locations/dhaka-north",
      renderedNap: { name: "City Clinic", address: "12 Gulshan Ave", telephone: "+8801700000001" },
      hreflangAlternates: [
        { lang: "en", href: "https://clinic.example.com/locations/dhaka-north" },
        { lang: "bn", href: "https://clinic.example.com/bn/locations/dhaka-north" },
        { lang: "x-default", href: "https://clinic.example.com/locations/dhaka-north" },
      ],
      jsonLdNodes: [
        {
          "@type": "MedicalClinic",
          name: "City Clinic",
          address: { streetAddress: "12 Gulshan Ave", addressLocality: "Dhaka" },
          telephone: "+880 1700 000002",
        },
        {
          "@type": "Review",
          author: { "@type": "Person", name: "Amina" },
        },
      ],
    });
    const byId = Object.fromEntries(result.findings.map((f) => [f.id, f]));
    expect(byId["local-entity-schema"]?.status).toBe("pass");
    expect(byId["local-nap-consistency"]?.status).toBe("fail");
    expect(byId["local-hreflang-geoslug"]?.status).toBe("pass");
    expect(byId["local-review-provenance"]?.status).toBe("fail");
  });

  it("Pack #5 (publisher): checks NewsArticle, author E-E-A-T, max-image-preview:large, and AI crawler policy", () => {
    const result = runVerticalPackAudit("publisher", {
      url: "https://news.example.com/2026/12/story",
      robotsMeta: "index, follow, max-image-preview:large",
      robotsTxt: {
        statusCode: 200,
        text: "User-agent: GPTBot\nDisallow: /premium/\nAllow: /\n\nUser-agent: ClaudeBot\nAllow: /\n",
      },
      jsonLdNodes: [
        {
          "@type": "NewsArticle",
          headline: "Market Update",
          datePublished: "2026-12-01T10:00:00Z",
          author: {
            "@type": "Person",
            name: "Tariq Hasan",
            url: "https://news.example.com/authors/tariq",
            jobTitle: "Senior Editor",
          },
          publisher: { "@type": "Organization", name: "Example News" },
          image: "https://news.example.com/hero.jpg",
        },
      ],
    });
    expect(result.summary.failed).toBe(0);
    expect(result.summary.passed).toBe(4);
  });

  it("Pack #6 (real-estate): checks RealEstateListing/Place, faceted crawl-budget traps, and expired listings", () => {
    const failResult = runVerticalPackAudit("real-estate", {
      url: "https://homes.example.com/dhaka?beds=3&baths=2&sort=price",
      canonicalUrl: "https://homes.example.com/dhaka?beds=3&baths=2&sort=price",
      httpStatus: 200,
      bodyText: "This property was recently sold and is off market.",
      jsonLdNodes: [
        {
          "@type": "RealEstateListing",
          name: "3BR Gulshan Condo",
          url: "https://homes.example.com/dhaka/123",
          datePosted: "2026-11-01",
          offers: { "@type": "Offer", price: "250000", priceCurrency: "USD", availability: "https://schema.org/InStock" },
        },
        {
          "@type": "Place",
          name: "Gulshan 2",
          address: { "@type": "PostalAddress", addressLocality: "Dhaka" },
          geo: { "@type": "GeoCoordinates", latitude: 23.79, longitude: 90.41 },
        },
      ],
    });
    const byId = Object.fromEntries(failResult.findings.map((f) => [f.id, f]));
    expect(byId["re-listing-schema"]?.status).toBe("pass");
    expect(byId["re-place-schema"]?.status).toBe("pass");
    expect(byId["re-faceted-crawl"]?.status).toBe("fail");
    expect(byId["re-expired-listing"]?.status).toBe("fail");
  });
});
