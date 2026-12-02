import type { ChecklistItem, CommonMistake, KpiBenchmark, SeoTemplate } from "./hotel/templates";
import type { PackSchemaRule } from "./types";

export interface OptInTemplateInput {
  id: string;
  slug: string;
  categorySlug: string;
  category: SeoTemplate["category"];
  title: string;
  metaTitle: string;
  metaDescription: string;
  directAnswer: string;
  difficulty: SeoTemplate["difficulty"];
  estimatedTime: string;
  schemaType: SeoTemplate["schemaType"];
  checklistPrefix: string;
  schemaRules: readonly PackSchemaRule[];
  schemaRuleTypes: readonly string[];
  extraChecklist: readonly ChecklistItem[];
  commonMistakes: CommonMistake[];
  kpiBenchmarks: KpiBenchmark[];
  contentMarkdown: string;
  relatedTemplateSlugs?: string[];
}

/**
 * Shared factory for opt-in vertical audit templates (issue #26 pattern).
 * Derives schema checklist items straight from the pack's PackSchemaRule[]
 * so template guidance and pack rules cannot drift.
 */
export function buildOptInAuditTemplate(input: OptInTemplateInput): SeoTemplate {
  const derivedSchemaItems: ChecklistItem[] = input.schemaRules
    .filter((rule) => input.schemaRuleTypes.includes(rule.jsonLdType))
    .map((rule) => {
      const recommended = rule.recommended ?? [];
      return {
        id: `${input.checklistPrefix}-schema-${rule.jsonLdType.toLowerCase()}`,
        task: `Verify ${rule.jsonLdType} schema on ${rule.pageTypes.join(" / ")} pages`,
        description: `${rule.rationale} Required: ${rule.required.join(", ")}. Recommended: ${
          recommended.length > 0 ? recommended.join(", ") : "none"
        }.`,
        priority: "Medium",
      };
    });

  return {
    id: input.id,
    slug: input.slug,
    categorySlug: input.categorySlug,
    category: input.category,
    title: input.title,
    metaTitle: input.metaTitle,
    metaDescription: input.metaDescription,
    directAnswer: input.directAnswer,
    difficulty: input.difficulty,
    estimatedTime: input.estimatedTime,
    defaultVariables: {
      brandName: "[Brand Name]",
      primaryKeyword: "[Primary Keyword]",
      targetUrl: "[Target URL]",
      locationNiche: "[Location Niche]",
      competitorDomain: "[Competitor Domain]",
    },
    checklist: [...input.extraChecklist, ...derivedSchemaItems],
    commonMistakes: input.commonMistakes,
    kpiBenchmarks: input.kpiBenchmarks,
    contentMarkdown: input.contentMarkdown,
    schemaType: input.schemaType,
    relatedTemplateSlugs: input.relatedTemplateSlugs ?? [
      "generative-engine-optimization-playbook",
      "faq-structured-entity-framework",
    ],
  };
}
