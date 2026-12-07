import { z } from "zod";
import { schemaOptimizationDeliverableSchema, type SchemaOptimizationDeliverable } from "./schema";

export function validateSchemaOptimizationDeliverable(input: unknown): {
  success: boolean;
  data?: SchemaOptimizationDeliverable;
  errors: string[];
} {
  const parsed = schemaOptimizationDeliverableSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  }

  const errors: string[] = [];
  const data = parsed.data;

  // Ensure each page has a parseable JSON-LD script with @context
  data.pages.forEach((page, idx) => {
    const scriptMatch = page.jsonLdScript.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
    if (!scriptMatch) {
      errors.push(`pages.${idx}.jsonLdScript: must contain a <script type="application/ld+json">...</script> block`);
      return;
    }
    const jsonText = scriptMatch[1].trim();
    try {
      const obj = JSON.parse(jsonText) as Record<string, unknown>;
      const ctx = obj["@context"];
      const hasContext = ctx === "https://schema.org" || (Array.isArray(ctx) && ctx.includes("https://schema.org"));
      if (!hasContext) {
        errors.push(`pages.${idx}.jsonLdScript: JSON-LD must include "@context": "https://schema.org"`);
      }
      if (!obj["@type"] && !obj["@graph"]) {
        errors.push(`pages.${idx}.jsonLdScript: JSON-LD must include @type or @graph`);
      }
    } catch (e) {
      errors.push(`pages.${idx}.jsonLdScript: invalid JSON (${e instanceof Error ? e.message : String(e)})`);
    }

    // grounding: page URL must be on same origin as primary
    try {
      const primaryHost = new URL(data.primaryUrl).hostname;
      const pageHost = new URL(page.url).hostname;
      if (pageHost !== primaryHost && !pageHost.endsWith(`.${primaryHost}`)) {
        errors.push(`pages.${idx}.url: must belong to target domain (${primaryHost})`);
      }
    } catch {
      errors.push(`pages.${idx}.url: invalid URL`);
    }
  });

  // Definition points titles sanity (non-empty handled by schema)
  const titles = data.definition.points.map((p) => p.title.toLowerCase());
  if (!titles.some((t) => t.includes("rich"))) errors.push("definition.points: must include Rich Snippets / Rich Results point");
  if (!titles.some((t) => t.includes("understanding") || t.includes("entity") || t.includes("context"))) {
    errors.push("definition.points: must include Search Engine/AI Understanding point");
  }
  if (!titles.some((t) => t.includes("click") || t.includes("ctr") || t.includes("discovery"))) {
    errors.push("definition.points: must include CTR/Qualified Discovery point");
  }

  return { success: errors.length === 0, data, errors };
}

export type SchemaOptimizationValidationResult = ReturnType<typeof validateSchemaOptimizationDeliverable>;
