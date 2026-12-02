---
title: "SaaS & B2B GEO, Comparison & llms.txt Audit"
category: "AI Search / GEO Optimization"
useCase: "Opt-in operator checklist for SoftwareApplication / FAQPage JSON-LD, comparison-page GEO entity coverage, and /llms.txt readiness"
targetEngines:
  - "Google Search"
  - "ChatGPT"
  - "Perplexity"
  - "Claude"
variables:
  - "brandDomain"
  - "canonicalUrl"
  - "auditDate"
version: "1.0.0"
provenance: "Operator checklist only. Values come from the audited page or are explicitly Not provided / Not measured."
---

# SaaS & B2B GEO, Comparison & llms.txt Audit

Audit date: {{auditDate}}. Property: {{brandDomain}} ({{canonicalUrl}}).

This template is opt-in and renders by explicit template ID via `TemplateProcessor`.

## 1. SoftwareApplication & FAQPage JSON-LD
- [ ] Verify `SoftwareApplication` declares `name`, `description`, `url`, and `applicationCategory`.
- [ ] Verify `FAQPage` `mainEntity` questions mirror visible pricing, security, and integration FAQs.

## 2. Comparison-Page GEO Entity Coverage
- [ ] Include explicit competitor entity headings, a structured comparison table, and a grounded direct-answer summary on `/vs` and alternative pages.

## 3. llms.txt Readiness
- [ ] Confirm `/llms.txt` answers HTTP 200 as plain Markdown with an H1 title, `> ` blockquote summary, `##` sections, and absolute HTTPS links.
