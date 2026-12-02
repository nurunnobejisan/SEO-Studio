---
title: "Real Estate & Listings Schema, Faceted Crawl & Expiry Audit"
category: "Technical SEO Audits"
useCase: "Opt-in operator checklist for RealEstateListing/Place structured data, faceted search crawl-budget rules, and expired-listing handling"
targetEngines:
  - "Google Search"
  - "Google Maps"
  - "AI Answer Engines"
variables:
  - "brandDomain"
  - "canonicalUrl"
  - "cityName"
  - "auditDate"
version: "1.0.0"
provenance: "Operator checklist only. Values come from the audited page or are explicitly Not provided / Not measured."
---

# Real Estate & Listings Schema, Faceted Crawl & Expiry Audit

Audit date: {{auditDate}}. Market: {{cityName}} — {{brandDomain}} ({{canonicalUrl}}).

This template is opt-in and renders by explicit template ID via `TemplateProcessor`.

## 1. RealEstateListing & Place Structured Data
- [ ] Verify `RealEstateListing` declares `name`, `url`, `datePosted`, and `offers`.
- [ ] Verify `Place`, `PostalAddress`, and `GeoCoordinates` match the property's street address and coordinates.

## 2. Faceted Search Crawl-Budget Rules
- [ ] Confirm multi-parameter filter/sort URLs (`?beds=`, `?baths=`, `?min_price=`, `?sort=`) canonicalise to the parent hub or emit `noindex`.

## 3. Expired-Listing Handling
- [ ] Confirm sold or off-market listings return HTTP `410`/`404` or explicitly mark `Offer.availability` as `SoldOut` / `Discontinued` with no soft-404 traps.
