import { KNOWN_SCHEMA_TYPES } from "@/core/ai/output-gates";
import type { ValidationOutcome } from "@/core/pipeline";
import type { TaskRunFlag } from "@/core/runs";
import { lintJsonLdNode } from "../../../healing/jsonld-linter";
import type { JsonLdNode } from "../../../rules/types";
import type { SchemaMarkupItemDraft, SchemaPageCandidate } from "./schema";

export type RichResultEligibility = "supported" | "partial" | "unsupported" | "unavailable";

export interface StructuredDataValidation {
  types: string[];
  errors: string[];
  warnings: string[];
  richResultEligibility: Array<{
    type: string;
    eligibility: RichResultEligibility;
    reason: string;
    /** Eligibility is a documented heuristic, never a promise of Google rendering. */
    provenance: "estimated" | "unavailable";
  }>;
}

/**
 * Curated subset of Schema.org types with a rich-result mapping in this repo.
 * Everything else is still validated as Schema.org, but is not claimed to be
 * rich-result eligible.
 */
const RICH_RESULT_TYPES: ReadonlySet<string> = new Set([
  "Article",
  "BreadcrumbList",
  "Event",
  "FAQPage",
  "Hotel",
  "Product",
]);

/**
 * Validate one JSON-LD block against the canonical Schema.org type list and the
 * required-property table already used by the self-healing linter. New fields
 * are additive; callers that ignore them see the same output as before.
 */
export function validateStructuredData(jsonLd: Record<string, unknown>): StructuredDataValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rawType = jsonLd["@type"];
  const types =
    typeof rawType === "string"
      ? [rawType]
      : Array.isArray(rawType)
        ? rawType.filter((entry): entry is string => typeof entry === "string")
        : [];

  if (types.length === 0) {
    errors.push("missing or invalid @type");
  }

  // Reuse the required-property rules instead of maintaining a second list.
  const lint = lintJsonLdNode(jsonLd as JsonLdNode, "$");
  for (const issue of lint.issues) {
    warnings.push(`${issue.path}: ${issue.message}`);
  }

  const richResultEligibility = types.map((type) => {
    if (!KNOWN_SCHEMA_TYPES.has(type)) {
      const reason = `"${type}" is not in the canonical Schema.org type list; eligibility cannot be established`;
      errors.push(`unknown schema type "${type}"`);
      return { type, eligibility: "unavailable" as const, reason, provenance: "unavailable" as const };
    }

    const missing = lint.issues
      .filter((issue) => issue.path.includes(`.${type}`) && issue.message.startsWith("missing required property"))
      .map((issue) => issue.message.replace('missing required property "', "").replace('"', ""));

    if (!RICH_RESULT_TYPES.has(type)) {
      return {
        type,
        eligibility: "unsupported" as const,
        reason: "valid Schema.org type, but no curated rich-result mapping is available in this repo",
        provenance: "estimated" as const,
      };
    }

    if (missing.length > 0) {
      return {
        type,
        eligibility: "partial" as const,
        reason: `missing required properties for ${type}: ${missing.join(", ")}`,
        provenance: "estimated" as const,
      };
    }

    return {
      type,
      eligibility: "supported" as const,
      reason: "curated required properties are present; actual Google rendering is not guaranteed",
      provenance: "estimated" as const,
    };
  });

  return { types, errors, warnings, richResultEligibility };
}

export function validateSchemaMarkupItems(opts: {
  draft: SchemaMarkupItemDraft[];
  candidates: SchemaPageCandidate[];
  propertyNotes?: string;
}): ValidationOutcome<SchemaMarkupItemDraft[]> {
  const flags: TaskRunFlag[] = [];
  const feedback: string[] = [];

  if (opts.candidates.length > 0 && opts.draft.length === 0) {
    feedback.push("Draft returned 0 JSON-LD schema items.");
  }

  const candidateByUrl = new Map(opts.candidates.map((c) => [c.pageUrl, c]));

  for (const item of opts.draft) {
    const candidate = candidateByUrl.get(item.pageUrl);
    if (!candidate) {
      feedback.push(`pageUrl "${item.pageUrl}" is not in the crawled page set.`);
      continue;
    }

    const ctx = item.jsonLd["@context"];
    if (ctx !== "https://schema.org" && ctx !== "http://schema.org") {
      feedback.push(`jsonLd["@context"] for ${item.pageUrl} must be "https://schema.org".`);
    }

    const type = item.jsonLd["@type"];
    if (!type || (typeof type !== "string" && !Array.isArray(type))) {
      feedback.push(`jsonLd["@type"] is missing or invalid for ${item.pageUrl}.`);
    }

    const structured = validateStructuredData(item.jsonLd);
    for (const error of structured.errors) {
      feedback.push(`jsonLd structured-data error on ${item.pageUrl}: ${error}`);
    }
    for (const warning of structured.warnings) {
      flags.push({
        code: "schema-required-property",
        message: `${warning} on ${item.pageUrl} — rich-result eligibility may be partial.`,
        severity: "warning",
        section: "schema",
      });
    }

    const rawExisting = candidate.existingJsonLdRaw.join("\n").toLowerCase();
    const notesLower = (opts.propertyNotes ?? "").toLowerCase();

    if ("aggregateRating" in item.jsonLd && !rawExisting.includes("aggregaterating") && !notesLower.includes("rating")) {
      flags.push({
        code: "ungrounded-schema-field",
        message: `Generated aggregateRating on ${item.pageUrl} without crawled rating evidence — verify before deploying.`,
        severity: "warning",
      });
    }
  }

  if (feedback.length > 0) {
    return { valid: false, feedback, flags };
  }

  return { valid: true, normalized: opts.draft, flags };
}
