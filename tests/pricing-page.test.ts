import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "../src/app/(app)/page";
import ArchitecturePage from "../src/app/(public)/architecture/page";
import ExtensionPage from "../src/app/(public)/extension/page";
import PricingPage, { metadata as pricingMetadata } from "../src/app/(public)/pricing/page";
import TemplatesPage from "../src/app/(public)/templates/page";
import sitemap from "../src/app/sitemap";
import { WorkspaceProvider } from "../src/components/shell/WorkspaceContext";
import {
  ILLUSTRATIVE_PRICING_LABEL,
  PRICING_TIERS,
} from "../src/config/pricing";

const ROOT = process.cwd();

describe("issue #29 — illustrative example pricing page", () => {
  it("renders one H1, all static tiers and an example label for every amount", () => {
    const html = renderToStaticMarkup(createElement(PricingPage));
    expect(html).toContain("Illustrative Plans for SEO &amp; GEO Studio");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Illustrative pricing tiers"');

    for (const tier of PRICING_TIERS) {
      expect(html).toContain(`<h2 class="text-heading text-text">${tier.name}</h2>`);
      expect(html).toContain(tier.amount);
      expect(html).toContain(tier.period);
      for (const feature of tier.features) expect(html).toContain(feature);
    }
    expect(html.split(ILLUSTRATIVE_PRICING_LABEL)).toHaveLength(PRICING_TIERS.length + 1);
    expect(html).not.toMatch(/traffic|ranking|citation/i);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("/checkout");
  });

  it("has strict-length unique metadata and a self canonical", () => {
    const title = String(pricingMetadata.title);
    const description = String(pricingMetadata.description);
    expect(title).toBe("Illustrative Example Pricing Tiers — SEO & GEO Studio");
    expect(title.length).toBeGreaterThanOrEqual(50);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeGreaterThanOrEqual(145);
    expect(description.length).toBeLessThanOrEqual(155);
    expect(pricingMetadata.alternates?.canonical).toBe("/pricing");
  });

  it("keeps tier copy in one typed config without billing or discounts", () => {
    expect(PRICING_TIERS.map((tier) => tier.name)).toEqual(["Starter", "Studio", "Enterprise"]);
    expect(PRICING_TIERS.map((tier) => tier.features.length)).toEqual([3, 3, 3]);
    expect(ILLUSTRATIVE_PRICING_LABEL).toBe("Example only — not a live offer / no checkout");
    const config = readFileSync(join(ROOT, "src/config/pricing.ts"), "utf8");
    for (const forbidden of ["stripe", "priceId", "discount", "paymentKey"]) {
      expect(config.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });

  it("is linked from public nav and included in the sitemap", () => {
    const header = readFileSync(
      join(ROOT, "src/components/shell/PublicHeader.tsx"),
      "utf8"
    );
    expect(header).toContain('{ label: "Pricing", href: "/pricing" }');
    // Existing links stay in place.
    for (const href of ["/", "/templates", "/strategy-matrix", "/architecture", "/extension"]) {
      expect(header).toContain(`href: "${href}"`);
    }

    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain("https://seo-studio-one.vercel.app/pricing");
    expect(urls).toContain("https://seo-studio-one.vercel.app/templates");
    expect(urls).toContain("https://seo-studio-one.vercel.app/strategy-matrix");
    expect(urls).toContain("https://seo-studio-one.vercel.app/architecture");
  });

  it("leaves existing public routes and the app dashboard rendering", () => {
    for (const [Page, heading] of [
      [TemplatesPage, "<h1"],
      [ArchitecturePage, "<h1"],
      [ExtensionPage, "<h1"],
    ] as const) {
      const html = renderToStaticMarkup(createElement(Page));
      expect(html).toContain(heading);
    }
    // The app dashboard route still resolves and renders its client surface
    // inside the provider that the real app shell supplies.
    const dashboardHtml = renderToStaticMarkup(
      createElement(WorkspaceProvider, null, createElement(Home))
    );
    expect(dashboardHtml).toContain("Run Complete Studio Audit");
  });
});
