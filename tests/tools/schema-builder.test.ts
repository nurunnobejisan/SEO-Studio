import { describe, expect, it } from "vitest";
import {
  buildBreadcrumbListJsonLd,
  buildFaqPageJsonLd,
  buildHotelJsonLd,
  createHotelFormDefaults,
} from "@/core/tools/schema-builder";

describe("B4 — Schema (JSON-LD) Builder core logic", () => {
  it("prefills only identity fields from active property and leaves amenities/ratings/prices blank (grounding rule)", () => {
    const defaults = createHotelFormDefaults({
      name: "The Nines",
      url: "https://www.thenines.com/",
      city: "Portland",
      state: "OR",
    });

    expect(defaults.name).toBe("The Nines");
    expect(defaults.url).toBe("https://www.thenines.com/");
    expect(defaults.address.addressLocality).toBe("Portland");
    expect(defaults.address.addressRegion).toBe("OR");
    expect(defaults.amenityFeature).toEqual([]);
    expect(defaults.starRating).toBe("");
    expect(defaults.priceRange).toBe("");
    expect(defaults.telephone).toBe("");
    expect(defaults.checkinTime).toBe("");
    expect(defaults.checkoutTime).toBe("");
  });

  it("builds valid Hotel JSON-LD and escapes </script> breakout sequences", () => {
    const res = buildHotelJsonLd({
      ...createHotelFormDefaults({
        name: "Grand </script> Hotel",
        url: "https://www.grandhotel.com/",
        city: "Portland",
        state: "OR",
      }),
      telephone: "+1-503-555-0199",
      checkinTime: "15:00",
      checkoutTime: "11:00",
      priceRange: "$$$",
      starRating: "4.5",
      amenityFeature: ["Fitness Center", "Rooftop Bar"],
      image: ["https://www.grandhotel.com/hero.jpg"],
      sameAs: ["https://www.instagram.com/grandhotel/"],
      geo: { latitude: "45.5189", longitude: "-122.6780" },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.jsonObject["@context"]).toBe("https://schema.org");
    expect(res.jsonObject["@type"]).toBe("Hotel");
    expect(res.jsonObject["checkinTime"]).toBe("15:00");
    expect(res.jsonObject["checkoutTime"]).toBe("11:00");
    expect(res.jsonObject["sameAs"]).toEqual(["https://www.instagram.com/grandhotel/"]);
    expect(res.prettyJson).not.toContain("</script>");
    expect(res.scriptTag).toContain('<script type="application/ld+json">');
  });

  it("validates required fields, absolute URLs, E.164 phone, and ISO time via zod", () => {
    const res = buildHotelJsonLd({
      ...createHotelFormDefaults(),
      name: "",
      url: "not-a-url",
      telephone: "abc",
      checkinTime: "25:99",
      starRating: "7",
      geo: { latitude: "45.5", longitude: "" },
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors["name"]).toBeDefined();
    expect(res.errors["url"]).toBeDefined();
    expect(res.errors["telephone"]).toBeDefined();
    expect(res.errors["checkinTime"]).toBeDefined();
    expect(res.errors["starRating"]).toBeDefined();
    expect(res.errors["geo"]).toBeDefined();
  });

  it("builds valid FAQPage and BreadcrumbList JSON-LD and rejects invalid entries", () => {
    const faq = buildFaqPageJsonLd({
      url: "https://www.example.com/faq",
      items: [{ question: "What time is check-in?", answer: "Check-in begins at 15:00." }],
    });
    expect(faq.ok).toBe(true);
    if (faq.ok) {
      expect(faq.jsonObject["@type"]).toBe("FAQPage");
    }

    const badBreadcrumb = buildBreadcrumbListJsonLd({
      items: [{ name: "Home", url: "/relative" }],
    });
    expect(badBreadcrumb.ok).toBe(false);

    const goodBreadcrumb = buildBreadcrumbListJsonLd({
      items: [
        { name: "Home", url: "https://www.example.com/" },
        { name: "Rooms", url: "https://www.example.com/rooms/" },
      ],
    });
    expect(goodBreadcrumb.ok).toBe(true);
    if (goodBreadcrumb.ok) {
      expect(goodBreadcrumb.jsonObject["@type"]).toBe("BreadcrumbList");
    }
  });
});
