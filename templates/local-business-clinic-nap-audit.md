---
title: "Local Business & Clinics NAP, Multi-Location & Review Audit"
category: "Local SEO & GBP Checklists"
useCase: "Opt-in operator checklist for LocalBusiness / MedicalClinic NAP consistency, multi-location hreflang/geo-slugs, and review schema provenance"
targetEngines:
  - "Google Search"
  - "Google Maps"
  - "Apple Maps"
variables:
  - "brandDomain"
  - "canonicalUrl"
  - "cityName"
  - "localPhoneNumber"
  - "auditDate"
version: "1.0.0"
provenance: "Operator checklist only. Values come from the audited page or are explicitly Not provided / Not measured."
---

# Local Business & Clinics NAP, Multi-Location & Review Audit

Audit date: {{auditDate}}. Location: {{cityName}} ({{canonicalUrl}}). Phone: {{localPhoneNumber}}.

This template is opt-in and renders by explicit template ID via `TemplateProcessor`.

## 1. LocalBusiness / MedicalClinic NAP Consistency
- [ ] Confirm visible Name, Address, and local Phone on {{canonicalUrl}} match `LocalBusiness` / `MedicalClinic` JSON-LD and directory profiles.
- [ ] Confirm `GeoCoordinates` (`latitude`, `longitude`) and `OpeningHoursSpecification` are present and accurate.

## 2. Multi-Location Hreflang & Geo-Slug Rules
- [ ] Confirm clean lowercase location slugs (`/locations/<city>` or `/clinics/<city>`) without tracking/filter parameters.
- [ ] Confirm multi-language `hreflang` alternates use valid BCP-47 tags (`en`, `bn`, `bn-Latn`) with self-reference and `x-default`.

## 3. Review Schema Provenance
- [ ] Confirm `Review` / `AggregateRating` nodes reference `itemReviewed`, `author`, and `reviewRating` backed by visible first-party evidence.
