import { z } from "zod";

/** Stored keyword data is versioned so a schema change cannot silently mix formats. */
export const KEYWORD_DATA_VERSION = 1;

export const KEYWORD_PROVENANCES = ["imported", "discovered", "demo"] as const;
export type KeywordProvenance = (typeof KEYWORD_PROVENANCES)[number];

export const PROVENANCE_LABELS: Record<KeywordProvenance, string> = {
  imported: "imported",
  discovered: "discovered",
  demo: "demo",
};

/** Never render a guessed number in place of a missing metric. */
export const UNAVAILABLE_METRIC = "unavailable";

export const DEMO_PROPERTY_LABEL = "Demo property";
export const DEMO_BANNER_TEXT = "Demo property — sample data, not measured for the active property";

export function propertyEmptyMessage(property: string): string {
  return `No keyword data for ${property}. Import a CSV (Semrush / Ahrefs / Google Keyword Planner / GSC export) or run Keyword Discovery.`;
}

export const propertyIdentitySchema = z.object({
  name: z.string(),
  url: z.string(),
});

export const keywordRowSchema = z.object({
  id: z.string(),
  keyword: z.string().min(1),
  /** null means unavailable — never substitute zero for a missing metric. */
  volume: z.number().int().nonnegative().nullable(),
  kd: z.number().min(0).max(100).nullable(),
  bucketId: z.string(),
  bucketName: z.string(),
  bucketSource: z.enum(["keyword", "group", "custom", "fallback"]),
  intent: z.string().nullable(),
  /** Display string ("12", "Position 4"), or null when unknown. */
  position: z.string().nullable(),
  provenance: z.enum(KEYWORD_PROVENANCES),
  sourceFiles: z.array(z.string()),
  pagePath: z.string().nullable(),
  rationale: z.string().nullable(),
  placement: z.string().nullable(),
  evidence: z.array(z.string()),
  /** Discovery ranking only; null for imported/demo rows. */
  score: z.number().nonnegative().nullable(),
});

export const keywordDatasetSchema = z.object({
  version: z.literal(KEYWORD_DATA_VERSION),
  property: propertyIdentitySchema,
  rows: z.array(keywordRowSchema),
  updatedAt: z.string(),
  sources: z.array(z.string()),
});

export const discoverRequestSchema = z.object({
  url: z.string().trim().min(1).max(2_000),
  maxPages: z.number().int().min(1).max(25).optional(),
});

export type PropertyIdentity = z.infer<typeof propertyIdentitySchema>;
export type KeywordRow = z.infer<typeof keywordRowSchema>;
export type KeywordDataset = z.infer<typeof keywordDatasetSchema>;
