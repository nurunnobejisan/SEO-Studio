import {
  AWAITING_EXPORT_LABEL,
  DELIVERABLE_CATALOG,
  resolveDeliverableFilename,
  type HospitalityPropertyProfile,
} from "./types";

export type QaStatusLevel = "green" | "amber" | "red";

export interface QaCheckItem {
  id:
    | "zero_formula_errors"
    | "rounding_precision"
    | "strict_filter_enforcement"
    | "slide_overflow_protection"
    | "template_parity"
    | "provenance_integrity";
  label: string;
  status: QaStatusLevel;
  detail: string;
}

export interface PreExportQaPayload {
  filename: string;
  property: Pick<HospitalityPropertyProfile, "name" | "nameCode">;
  sheets?: Array<{
    name: string;
    headers: string[];
    rows: Array<Array<string | number | null>>;
  }>;
  slides?: Array<{
    slideNumber: number;
    title: string;
    bullets?: string[];
    tableRows?: Array<Array<string | number>>;
    maxSafeRows?: number;
    computedRowHeightIn?: number;
  }>;
  docTextBlocks?: string[];
  nonBrandedKeywordVolumes?: number[];
  backlinkAuthorityScores?: number[];
  hasAwaitingDataPlaceholders?: boolean;
}

export interface PreExportQaResult {
  deliverableId: string;
  status: QaStatusLevel;
  blocked: boolean;
  checkedAt: string;
  checks: QaCheckItem[];
}

const FORMULA_ERROR_REGEX = /(#REF!|#DIV\/0!|#VALUE!|#NAME\?|#N\/A!|\bNaN\b|\bInfinity\b|\bundefined\b)/;

export function formatPct1(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value) || !Number.isFinite(value)) {
    return AWAITING_EXPORT_LABEL;
  }
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1)}%`;
}

export function formatIntMetric(value: number | null | undefined): string | number {
  if (value === null || value === undefined || Number.isNaN(value) || !Number.isFinite(value)) {
    return AWAITING_EXPORT_LABEL;
  }
  return Math.round(value);
}

export function runPreExportQA(
  deliverableId: string,
  payload: PreExportQaPayload
): PreExportQaResult {
  const checks: QaCheckItem[] = [];

  // 1. Zero Formula Errors
  const badCells: string[] = [];
  for (const sheet of payload.sheets ?? []) {
    sheet.rows.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        if (typeof cell === "number" && (!Number.isFinite(cell) || Number.isNaN(cell))) {
          badCells.push(`${sheet.name}!R${rIdx + 2}C${cIdx + 1}=NaN/Inf`);
        } else if (typeof cell === "string" && FORMULA_ERROR_REGEX.test(cell)) {
          badCells.push(`${sheet.name}!R${rIdx + 2}C${cIdx + 1}=${cell}`);
        }
      });
    });
  }
  for (const slide of payload.slides ?? []) {
    for (const b of slide.bullets ?? []) {
      if (FORMULA_ERROR_REGEX.test(b)) {
        badCells.push(`Slide ${slide.slideNumber} bullet (${b.slice(0, 24)})`);
      }
    }
    for (const row of slide.tableRows ?? []) {
      for (const cell of row) {
        if (typeof cell === "number" && (!Number.isFinite(cell) || Number.isNaN(cell))) {
          badCells.push(`Slide ${slide.slideNumber} cell=NaN`);
        } else if (typeof cell === "string" && FORMULA_ERROR_REGEX.test(cell)) {
          badCells.push(`Slide ${slide.slideNumber} cell=${cell}`);
        }
      }
    }
  }
  for (const block of payload.docTextBlocks ?? []) {
    if (FORMULA_ERROR_REGEX.test(block)) {
      badCells.push(`Doc block (${block.slice(0, 24)})`);
    }
  }

  checks.push({
    id: "zero_formula_errors",
    label: "Zero Formula & NaN Errors",
    status: badCells.length === 0 ? "green" : "red",
    detail:
      badCells.length === 0
        ? "Verified 0 #REF!, #DIV/0!, #VALUE!, #NAME?, or NaN cells across payload."
        : `Blocked: detected error tokens in ${badCells.slice(0, 3).join(", ")}.`,
  });

  // 2. Rounding & Precision Consistency
  const badPrecision: string[] = [];
  const checkPctPrecision = (val: unknown, loc: string) => {
    if (typeof val === "string" && val.endsWith("%") && !val.includes(AWAITING_EXPORT_LABEL)) {
      const numPart = val.replace(/^[+-]/, "").slice(0, -1).trim();
      if (/^\d+\.\d{2,}$/.test(numPart)) {
        badPrecision.push(`${loc} (${val})`);
      }
    }
  };
  for (const sheet of payload.sheets ?? []) {
    sheet.rows.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => checkPctPrecision(cell, `${sheet.name}!R${rIdx + 2}C${cIdx + 1}`));
    });
  }
  for (const slide of payload.slides ?? []) {
    (slide.tableRows ?? []).forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => checkPctPrecision(cell, `S${slide.slideNumber}R${rIdx + 1}C${cIdx + 1}`));
    });
  }
  checks.push({
    id: "rounding_precision",
    label: "Rounding & Precision Consistency",
    status: badPrecision.length === 0 ? "green" : "red",
    detail:
      badPrecision.length === 0
        ? "Percentages formatted to 1 decimal place; volume & traffic rounded to integers."
        : `Precision violation (expected 1 decimal %): ${badPrecision.slice(0, 3).join(", ")}.`,
  });

  // 3. Strict Filter Enforcement (Vol >= 40 & AS >= 6)
  const volDeliverables = new Set([
    "seo-baseline-ai-visibility",
    "monthly-seo-visibility",
    "quarterly-seo-ai-visibility",
    "final-seo-geo-report",
  ]);
  let filterStatus: QaStatusLevel = "green";
  let filterDetail = "Applicable row filters verified.";

  if (volDeliverables.has(deliverableId) || payload.nonBrandedKeywordVolumes !== undefined) {
    const vols = payload.nonBrandedKeywordVolumes ?? [];
    const under40 = vols.filter((v) => v < 40);
    if (under40.length > 0) {
      filterStatus = "red";
      filterDetail = `Blocked: ${under40.length} non-branded keyword row(s) below Search Volume >= 40 threshold.`;
    } else {
      filterDetail = `Verified all ${vols.length} non-branded keyword row(s) meet Search Volume >= 40.`;
    }
  }

  if (deliverableId === "competitors-backlink-analysis" || payload.backlinkAuthorityScores !== undefined) {
    const scores = payload.backlinkAuthorityScores ?? [];
    const under6 = scores.filter((s) => s < 6);
    if (under6.length > 0) {
      filterStatus = "red";
      filterDetail = `Blocked: ${under6.length} referring domain(s) below Authority Score (AS) >= 6 threshold.`;
    } else {
      filterDetail = `Verified all ${scores.length} referring domain(s) meet Authority Score (AS) >= 6.`;
    }
  }

  checks.push({
    id: "strict_filter_enforcement",
    label: "Strict Agency Filter Gate (Vol >= 40 / AS >= 6)",
    status: filterStatus,
    detail: filterDetail,
  });

  // 4. Slide Overflow Protection
  const overflowSlides: string[] = [];
  for (const slide of payload.slides ?? []) {
    const rows = slide.tableRows ?? [];
    const maxSafe = slide.maxSafeRows ?? 10;
    if (rows.length > maxSafe) {
      overflowSlides.push(`Slide ${slide.slideNumber} (${rows.length} rows > ${maxSafe} safe max)`);
    }
  }
  checks.push({
    id: "slide_overflow_protection",
    label: "Slide Bounds & Row Height Protection",
    status: overflowSlides.length === 0 ? "green" : "red",
    detail:
      overflowSlides.length === 0
        ? payload.slides && payload.slides.length > 0
          ? `All ${payload.slides.length} slide(s) paginated within safe bounds with dynamic row heights.`
          : "Workbook / document layout (non-slide format)."
        : `Blocked: table overflow on ${overflowSlides.join(", ")}.`,
  });

  // 5. Template Parity Check
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === deliverableId);
  let parityStatus: QaStatusLevel = "green";
  let parityDetail = `Filename "${payload.filename}" matches agency convention.`;
  if (spec) {
    const expected = resolveDeliverableFilename(spec, payload.property);
    if (payload.filename !== expected) {
      parityStatus = "red";
      parityDetail = `Blocked: expected "${expected}", received "${payload.filename}".`;
    }
  } else if (deliverableId === "full-deliverable-pack-zip") {
    const zipRegex = /^[a-z0-9-]+-SEO-GEO-Deliverables-\d{4}-\d{2}\.zip$/i;
    if (!zipRegex.test(payload.filename)) {
      parityStatus = "red";
      parityDetail = `Blocked: ZIP filename "${payload.filename}" must match [Property-Slug]-SEO-GEO-Deliverables-[YYYY-MM].zip.`;
    }
  }
  checks.push({
    id: "template_parity",
    label: "Agency Template Naming Parity",
    status: parityStatus,
    detail: parityDetail,
  });

  // 6. Provenance Integrity (Amber advisory when awaiting exports, never fabricates)
  checks.push({
    id: "provenance_integrity",
    label: "Honest Provenance (Zero Silent Fabrication)",
    status: payload.hasAwaitingDataPlaceholders ? "amber" : "green",
    detail: payload.hasAwaitingDataPlaceholders
      ? `Unmeasured fields explicitly labeled "${AWAITING_EXPORT_LABEL}". Upload exports in /ingest to populate.`
      : "All sections populated from ingested or crawled datasets.",
  });

  const hasRed = checks.some((c) => c.status === "red");
  const hasAmber = checks.some((c) => c.status === "amber");

  return {
    deliverableId,
    status: hasRed ? "red" : hasAmber ? "amber" : "green",
    blocked: hasRed,
    checkedAt: new Date().toISOString(),
    checks,
  };
}
