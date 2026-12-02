---
title: "E-commerce Product, Offer & Variant Canonical Audit"
category: "Technical SEO Audits"
useCase: "Opt-in operator checklist for Product, Offer, AggregateRating, MerchantReturnPolicy, variant canonicals, pagination traps, and out-of-stock handling"
targetEngines:
  - "Google Search"
  - "Google Shopping"
  - "AI Answer Engines"
variables:
  - "brandDomain"
  - "canonicalUrl"
  - "auditDate"
version: "1.0.0"
provenance: "Operator checklist only. Values come from the audited page or are explicitly Not provided / Not measured."
---

# E-commerce Product, Offer & Variant Canonical Audit

Audit date: {{auditDate}}. Store: {{brandDomain}} ({{canonicalUrl}}).

This template is opt-in and renders by explicit template ID via `TemplateProcessor`.

## 1. Product, Offer, AggregateRating & MerchantReturnPolicy Schema
- [ ] Verify `Product` JSON-LD declares `name`, `image`, `brand`, `sku`, and `offers`.
- [ ] Verify `Offer` declares `priceCurrency`, `price`, `url`, and `availability` matching the live DOM.
- [ ] Verify `AggregateRating` carries `ratingValue` and `reviewCount` backed by visible on-site reviews only.
- [ ] Verify `MerchantReturnPolicy` (`applicableCountry`, `returnPolicyCategory`, `merchantReturnDays`) matches published return policy terms.

## 2. Variant Canonicals & Pagination Traps
- [ ] Confirm `?variant=`, `?color=`, `?size=`, and `?sort=` URLs canonicalise to the parent product or collection URL.
- [ ] Confirm paginated collection URLs (`?page=2+`) self-canonicalise rather than collapsing to page 1.

## 3. Out-of-Stock Handling
- [ ] When a SKU is out of stock on the page, emit `OutOfStock` or `Discontinued` in `Offer.availability` and avoid soft-404 responses.
