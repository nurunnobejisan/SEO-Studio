import type { SeoTemplate } from "../hotel/templates";
import { buildOptInAuditTemplate } from "../opt-in-template-helper";
import { LOCAL_BUSINESS_SCHEMA_RULES } from "./schema-rules";

export const LOCAL_BUSINESS_CLINIC_AUDIT_TEMPLATE: SeoTemplate = buildOptInAuditTemplate({
  id: "local-business-clinic-nap-audit",
  slug: "local-business-clinic-nap-audit",
  categorySlug: "local-seo",
  category: "Local SEO & GBP Checklists",
  title: "Local Business & Clinics NAP, Multi-Location & Review Audit",
  metaTitle: "Local Business MedicalClinic NAP Hreflang Review Audit",
  metaDescription:
    "Opt-in operator checklist for LocalBusiness and MedicalClinic NAP consistency, multi-location hreflang/geo-slugs, and review schema provenance.",
  directAnswer:
    "Use this opt-in checklist to verify LocalBusiness/MedicalClinic NAP parity between visible DOM and JSON-LD, multi-location hreflang and geo-slug hygiene, and attributable review provenance.",
  difficulty: "Intermediate",
  estimatedTime: "45–60 minutes",
  schemaType: "LocalBusiness",
  checklistPrefix: "local-audit",
  schemaRules: LOCAL_BUSINESS_SCHEMA_RULES,
  schemaRuleTypes: ["LocalBusiness", "Service", "OpeningHoursSpecification", "GeoCoordinates"],
  extraChecklist: [
    {
      id: "local-audit-medicalclinic-nap",
      task: "Check LocalBusiness / MedicalClinic NAP parity",
      description:
        "Confirm rendered Name, Street Address, and local Phone on [Target URL] match LocalBusiness/MedicalClinic JSON-LD and GBP without central-call-center substitution.",
      priority: "High",
    },
    {
      id: "local-audit-multilocation-hreflang",
      task: "Validate multi-location geo-slugs and hreflang alternates",
      description:
        "Ensure city/clinic slugs follow clean lowercase paths (/locations/<city> or /clinics/<city>) and any localized hreflang cluster uses valid BCP-47 tags (en, bn, bn-Latn) with self-reference and x-default.",
      priority: "High",
    },
    {
      id: "local-audit-review-provenance",
      task: "Audit Review & AggregateRating schema provenance",
      description:
        "Confirm review markup includes itemReviewed, author, reviewRating (with visible on-page evidence) and never reuses unverified third-party directory totals as first-party reviews.",
      priority: "High",
    },
  ],
  commonMistakes: [
    {
      mistake: "Using one toll-free number across every clinic location page",
      impact: "Breaks local NAP disambiguation across map packs and AI answers.",
      remediation: "Publish each clinic's direct local phone number in visible copy and JSON-LD.",
    },
    {
      mistake: "Shipping unattributed AggregateRating on MedicalClinic pages",
      impact: "Triggers YMYL/review schema policy violations.",
      remediation: "Attach Review/AggregateRating only when grounded on-page patient feedback exists.",
    },
  ],
  kpiBenchmarks: [
    {
      metric: "NAP parity across location pages",
      target: "100% match between visible DOM, JSON-LD, and directory profile",
      timeframe: "Per audit",
    },
    {
      metric: "Geo-slug & hreflang validity",
      target: "0 invalid BCP-47 tags or missing self-referential alternates",
      timeframe: "Per audit",
    },
  ],
  contentMarkdown: `# Local Business & Clinics Audit — [Brand Name]

## NAP Consistency (LocalBusiness / MedicalClinic)
- [ ] Visible Name, Address, Phone on [Target URL] match JSON-LD and GBP exactly.
- [ ] GeoCoordinates (latitude, longitude) and OpeningHoursSpecification match clinic hours.

## Multi-Location Hreflang & Geo-Slugs
- [ ] Clean geo-slugs (/locations/<city> or /clinics/<city>) without duplicate query parameters.
- [ ] Hreflang alternates use valid BCP-47 tags with reciprocal return links and x-default.

## Review Schema Provenance
- [ ] Every Review / AggregateRating node cites itemReviewed, author, and visible review evidence.`,
});

export function getLocalBusinessAuditTemplate(): SeoTemplate {
  return LOCAL_BUSINESS_CLINIC_AUDIT_TEMPLATE;
}
