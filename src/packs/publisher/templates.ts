import type { SeoTemplate } from "../hotel/templates";
import { buildOptInAuditTemplate } from "../opt-in-template-helper";
import { PUBLISHER_SCHEMA_RULES } from "./schema-rules";

export const PUBLISHER_NEWS_EEAT_AUDIT_TEMPLATE: SeoTemplate = buildOptInAuditTemplate({
  id: "publisher-news-eeat-audit",
  slug: "publisher-news-eeat-audit",
  categorySlug: "on-page",
  category: "On-Page Content Briefs",
  title: "News & Editorial E-E-A-T, Image Preview & AI Crawler Audit",
  metaTitle: "NewsArticle Article E-E-A-T max-image-preview AI Crawler Audit",
  metaDescription:
    "Opt-in operator checklist for NewsArticle/Article JSON-LD, author Person E-E-A-T signals, max-image-preview:large, and AI crawler policies.",
  directAnswer:
    "Use this opt-in checklist to verify NewsArticle/Article markup, named author Person E-E-A-T entities, max-image-preview:large directives, and explicit robots.txt policies for AI crawlers.",
  difficulty: "Intermediate",
  estimatedTime: "40–50 minutes",
  schemaType: "NewsArticle",
  checklistPrefix: "publisher-audit",
  schemaRules: PUBLISHER_SCHEMA_RULES,
  schemaRuleTypes: ["NewsArticle", "Article", "Person", "BreadcrumbList"],
  extraChecklist: [
    {
      id: "publisher-audit-author-eeat",
      task: "Verify author Person E-E-A-T entity signals",
      description:
        "Ensure every article links to a dedicated author bio URL and emits Person JSON-LD with name, url, jobTitle/worksFor, and verifiable sameAs profile links.",
      priority: "High",
    },
    {
      id: "publisher-audit-max-image-preview",
      task: "Enforce max-image-preview:large robots meta directive",
      description:
        "Confirm <meta name=\"robots\" content=\"...max-image-preview:large...\"> is present on article pages so Google Discover and Top Stories can render full-bleed thumbnails.",
      priority: "High",
    },
    {
      id: "publisher-audit-ai-crawlers",
      task: "Audit robots.txt AI crawler policies explicitly",
      description:
        "Verify intentional Allow/Disallow directives for GPTBot, ClaudeBot, PerplexityBot, and Google-Extended in /robots.txt instead of leaving crawler policy implicit.",
      priority: "High",
    },
  ],
  commonMistakes: [
    {
      mistake: "Using generic 'Staff' or Organization as the NewsArticle author",
      impact: "Weakens E-E-A-T attribution and Discover/AI citation eligibility.",
      remediation: "Link each article to a named Person entity with a live bio URL.",
    },
    {
      mistake: "Omitting max-image-preview:large on editorial templates",
      impact: "Thumbnails render small or are excluded from Google Discover cards.",
      remediation: "Emit max-image-preview:large in the robots meta directive alongside >=1200px hero images.",
    },
  ],
  kpiBenchmarks: [
    {
      metric: "NewsArticle + Person E-E-A-T coverage",
      target: "100% of editorial articles include headline, dates, image, and named Person author",
      timeframe: "Per audit",
    },
    {
      metric: "Discover & AI policy readiness",
      target: "max-image-preview:large present + explicit robots.txt rules for tracked AI bots",
      timeframe: "Per audit",
    },
  ],
  contentMarkdown: `# News & Editorial E-E-A-T Audit — [Brand Name]

## NewsArticle / Article & Author E-E-A-T
- [ ] NewsArticle / Article on [Target URL]: headline, datePublished, dateModified, image, publisher, mainEntityOfPage.
- [ ] Author Person entity: name, live author bio url, jobTitle, and sameAs links.

## Discover & Robots Directives
- [ ] <meta name="robots"> includes max-image-preview:large.

## AI Crawler Policy
- [ ] /robots.txt declares explicit Allow/Disallow policy for GPTBot, ClaudeBot, PerplexityBot, and Google-Extended.`,
});

export function getPublisherAuditTemplate(): SeoTemplate {
  return PUBLISHER_NEWS_EEAT_AUDIT_TEMPLATE;
}
