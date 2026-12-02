import type { SeoTemplate } from "../hotel/templates";
import { buildOptInAuditTemplate } from "../opt-in-template-helper";
import { SAAS_SCHEMA_RULES } from "./schema-rules";

export const SAAS_GEO_LLMS_AUDIT_TEMPLATE: SeoTemplate = buildOptInAuditTemplate({
  id: "saas-geo-llms-audit",
  slug: "saas-geo-llms-audit",
  categorySlug: "ai-geo",
  category: "AI Search / GEO Optimization",
  title: "SaaS & B2B GEO, Comparison & llms.txt Audit",
  metaTitle: "SaaS B2B SoftwareApplication FAQPage GEO llms.txt Audit",
  metaDescription:
    "Opt-in operator checklist for SoftwareApplication and FAQPage JSON-LD, comparison-page GEO entity coverage, and llms.txt readiness.",
  directAnswer:
    "Use this opt-in checklist to audit SoftwareApplication and FAQPage structured data, comparison-page entity coverage, and /llms.txt readiness on B2B SaaS properties without fabricating benchmarks.",
  difficulty: "Intermediate",
  estimatedTime: "40–55 minutes",
  schemaType: "SoftwareApplication",
  checklistPrefix: "saas-audit",
  schemaRules: SAAS_SCHEMA_RULES,
  schemaRuleTypes: ["SoftwareApplication", "FAQPage", "Article", "BreadcrumbList"],
  extraChecklist: [
    {
      id: "saas-audit-comparison-geo",
      task: "Verify comparison-page GEO entity coverage",
      description:
        "On /vs and alternative pages, include explicit competitor entity headings, a structured comparison table, direct-answer summary block, and dated feature criteria.",
      priority: "High",
    },
    {
      id: "saas-audit-llms-txt",
      task: "Validate /llms.txt readiness and canonical links",
      description:
        "Confirm /llms.txt returns HTTP 200 plain Markdown with an H1 brand name, blockquote summary (> ...), ## sections, and absolute HTTPS links to docs, pricing, and security pages.",
      priority: "High",
    },
  ],
  commonMistakes: [
    {
      mistake: "Shipping empty FAQPage JSON-LD or claims absent from visible copy",
      impact: "Answer engines skip the page or distrust pricing/integration claims.",
      remediation: "Keep Question/acceptedAnswer pairs strictly aligned with visible pricing/docs FAQs.",
    },
    {
      mistake: "Serving HTML or relative paths in /llms.txt",
      impact: "LLM crawlers fail to parse product documentation indexes.",
      remediation: "Serve plain UTF-8 Markdown validated by validateLlmsTxt().",
    },
  ],
  kpiBenchmarks: [
    {
      metric: "llms.txt validator score",
      target: "100 / 100 across H1, blockquote summary, sections, and absolute links",
      timeframe: "Per audit",
    },
    {
      metric: "Comparison GEO coverage",
      target: "Every /vs page includes structured comparison table + direct-answer summary",
      timeframe: "Per audit",
    },
  ],
  contentMarkdown: `# SaaS & B2B GEO + llms.txt Audit — [Brand Name]

## Structured Data
- [ ] SoftwareApplication on [Target URL]: name, description, url, applicationCategory, offers.
- [ ] FAQPage: visible buyer questions (pricing, security, integrations) mirrored in mainEntity.

## Comparison-Page GEO Coverage
- [ ] Explicit entity sections comparing [Brand Name] vs [Competitor Domain] with structured comparison table.
- [ ] Concise 45–60 word direct-answer summary grounded in verifiable product facts.

## llms.txt Readiness
- [ ] /llms.txt returns HTTP 200 plain Markdown with H1, '> summary', ## sections, and absolute links.`,
});

export function getSaasAuditTemplate(): SeoTemplate {
  return SAAS_GEO_LLMS_AUDIT_TEMPLATE;
}
