import { TRAINED_KEYWORD_DELIVERABLES, type TrainedKeywordDeliverable } from "@/data/trained-keyword-matrices";
import { classifyText, slugify } from "@/lib/engine/bucket";
import { normalizeKeyword } from "@/lib/engine/normalize";
import { DEMO_PROPERTY_LABEL, type KeywordDataset, type KeywordRow } from "./schemas";

/** A synthetic identity: demo rows are never written to a real property's bucket. */
export const DEMO_IDENTITY = {
  name: "demo-property",
  url: "demo://trained-keyword-matrices",
} as const;

export const DEMO_SELECTOR_LABEL = `${DEMO_PROPERTY_LABEL} — sample data`;

/** All trained matrices are demo-only samples, never active-property data. */
export const DEMO_SAMPLES = TRAINED_KEYWORD_DELIVERABLES.map((deliverable) => ({
  id: deliverable.id,
  label: `${deliverable.propertyName} (sample data)`,
}));

/**
 * Converts a trained deliverable to clearly-labelled sample rows. Kept here so
 * the trained data file itself stays untouched and sample metrics are never
 * presented as measured for an active property.
 */
export function toDemoDataset(
  deliverable: TrainedKeywordDeliverable = TRAINED_KEYWORD_DELIVERABLES[0],
): KeywordDataset {
  const rows: KeywordRow[] = deliverable.matrix.map((row) => {
    const bucket = classifyText(row.bucket) ?? classifyText(row.keyword);
    const slug = slugify(row.bucket || row.keyword);
    return {
      id: `demo:${deliverable.id}:${row.pageId}:${normalizeKeyword(row.keyword)}`,
      keyword: row.keyword,
      volume: row.volume,
      kd: row.kd,
      bucketId: bucket?.id ?? (slug ? `custom:${slug}` : "unassigned"),
      bucketName: row.bucket || bucket?.name || "Unassigned",
      bucketSource: "custom",
      intent: null,
      position: row.currentRank || null,
      provenance: "demo",
      sourceFiles: [`trained-keyword-matrices.ts#${deliverable.id}`],
      pagePath: row.path || null,
      rationale: row.rationale || null,
      placement: row.placement || null,
      evidence: [],
      score: null,
    };
  });

  return {
    version: 1,
    property: { ...DEMO_IDENTITY },
    rows,
    updatedAt: "",
    sources: ["trained-keyword-matrices.ts (sample data)"],
  };
}
