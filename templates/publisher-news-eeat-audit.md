---
title: "News & Editorial E-E-A-T, Image Preview & AI Crawler Audit"
category: "On-Page Content Briefs"
useCase: "Opt-in operator checklist for NewsArticle/Article JSON-LD, author Person E-E-A-T signals, max-image-preview:large, and AI crawler policy checks"
targetEngines:
  - "Google Search"
  - "Google Discover"
  - "Top Stories"
  - "AI Answer Engines"
variables:
  - "brandDomain"
  - "canonicalUrl"
  - "auditDate"
version: "1.0.0"
provenance: "Operator checklist only. Values come from the audited page or are explicitly Not provided / Not measured."
---

# News & Editorial E-E-A-T, Image Preview & AI Crawler Audit

Audit date: {{auditDate}}. Publication: {{brandDomain}} ({{canonicalUrl}}).

This template is opt-in and renders by explicit template ID via `TemplateProcessor`.

## 1. NewsArticle / Article & Author Person E-E-A-T
- [ ] Verify `NewsArticle` / `Article` declares `headline`, `datePublished`, `dateModified`, `author`, `publisher`, `image`, and `mainEntityOfPage`.
- [ ] Verify `Person` author markup includes `name`, live author bio `url`, `jobTitle`, and `sameAs` links.

## 2. Discover Image Preview Directive
- [ ] Confirm `<meta name="robots">` contains `max-image-preview:large`.

## 3. AI Crawler Policy Checks
- [ ] Confirm `/robots.txt` declares explicit `Allow` / `Disallow` directives for `GPTBot`, `ClaudeBot`, `PerplexityBot`, and `Google-Extended`.
