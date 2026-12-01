---
title: "Hotel Booking Flow & Local SEO Audit"
category: "Local SEO & GBP Checklists"
useCase: "Opt-in operator checklist for booking-flow reachability, NAP consistency and Hotel / HotelRoom / LodgingBusiness schema"
targetEngines:
  - "Google Search"
  - "Google Maps"
  - "Apple Maps"
  - "OTA listing pages"
variables:
  - "canonicalHotelName"
  - "cityName"
  - "stateCode"
  - "localPhoneNumber"
  - "canonicalUrl"
  - "directBookingUrl"
  - "brandDomain"
  - "loyaltyProgram"
  - "checkInOutPolicy"
  - "hasHotelSchema"
  - "hasFaqSchema"
  - "entityDensityScore"
  - "citationReadinessScore"
  - "auditDate"
version: "1.0.0"
provenance: "Operator checklist only. Values come from the audited page or are explicitly Not provided / Not measured; no volume, CPC, score or offer figures are asserted."
---

# Hotel Booking Flow & Local SEO Audit

Audit date: {{auditDate}}. Property: {{canonicalHotelName}} ({{cityName}}, {{stateCode}}).

This template is opt-in. It renders through the existing `TemplateProcessor`
preview by explicit template ID and does not alter the default batch library.

## 1. Booking flow

- [ ] Every bookable URL reaches the property's reservation path at {{directBookingUrl}}.
- [ ] The canonical property page is {{canonicalUrl}}; record intermediate redirects rather than hiding them.
- [ ] Published policies: {{checkInOutPolicy}}
- [ ] Rate, discount and cancellation statements are copied only from the live booking page. No offer terms are supplied by this template.
- [ ] {{loyaltyProgram}} benefits are stated only when the current booking page publishes them.

## 2. Local SEO / NAP

- [ ] Name: {{canonicalHotelName}} — compare with the Google Business Profile, Apple Maps and OTA listing names.
- [ ] Address: compare the street address on each listing with the property page. This pipeline does not supply a street-address value; log mismatches without inventing one.
- [ ] Local phone: {{localPhoneNumber}} — if blank, mark the field missing instead of substituting a central reservations number.
- [ ] Local citations resolve to the property's canonical URL, not a brand homepage or multi-property results grid.
- [ ] Brand domain: {{brandDomain}} — confirm it is the domain actually used by the booking path.

## 3. Schema

- [ ] Hotel / LodgingBusiness: `name`, `address`, `telephone`, `url` are present and match the audited page (pack rule: required fields).
- [ ] Offer: `priceCurrency`, `price`, `url`, `itemOffered` are present with a Hotel/LodgingBusiness parent (pack rule from `src/packs/hotel/schema-rules.ts`).
- [ ] HotelRoom: room attributes are sourced from the audited room page and attached to the parent entity; no square footage or rate defaults.
- [ ] FAQPage: `mainEntity` contains real question/answer pairs only.

Signals from the existing GEO score (reported, not invented): Hotel schema `{{hasHotelSchema}}`, FAQ schema `{{hasFaqSchema}}`, entity density `{{entityDensityScore}}`, citation readiness `{{citationReadinessScore}}`.

## 4. Findings

Record one row per checked item with: source URL, observed value, expected value (or "not provided"), and whether the item passed. Leave score cells empty when no measurement exists.
