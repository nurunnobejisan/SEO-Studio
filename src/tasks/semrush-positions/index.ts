/**
 * Semrush Organic Positions final-client-file conversion task.
 *
 * Pipeline: parse raw Semrush Organic Positions export (`.xlsx` / `.csv` /
 * `.tsv`) → transform to the final 6-column client file → write formatted
 * workbook → name the file from the selected property.
 *
 * No Semrush API calls happen here; the raw export only ever comes from an
 * operator-uploaded file.
 */

import { buildSemrushPositionsFilename } from "./filename";
import { parseSemrushPositionsBuffer, parseSemrushPositionsText, type SemrushPositionsParsedFile } from "./parser";
import { SEMURUSH_POSITIONS_OUTPUT_COLUMNS, transformSemrushPositions, type SemrushPositionsTransformInput } from "./transformer";
import { writeSemrushPositionsWorkbook, type SemrushPositionsWorkbookResult } from "./writer";

export interface SemrushPositionsConversionRequest {
  propertyName?: string;
  fileName?: string;
  text?: string;
  base64?: string;
}

export interface SemrushPositionsConversionSuccess {
  ok: true;
  filename: string;
  workbook: SemrushPositionsWorkbookResult;
  parsed: SemrushPositionsParsedFile;
  columns: string[];
}

export interface SemrushPositionsConversionBlocked {
  ok: false;
  error: string;
}

export type SemrushPositionsConversionResult = SemrushPositionsConversionSuccess | SemrushPositionsConversionBlocked;

export { buildSemrushPositionsFilename } from "./filename";
export { parseSemrushPositionsBuffer, parseSemrushPositionsText } from "./parser";
export { SEMURUSH_POSITIONS_OUTPUT_COLUMNS, transformSemrushPositions } from "./transformer";
export { buildSemrushPositionsWorkbook, writeSemrushPositionsWorkbook } from "./writer";

export const SEMURUSH_POSITIONS_ACCEPTED_EXTENSIONS = [".xlsx", ".xls", ".csv", ".tsv"] as const;

export function convertSemrushPositionsToFinalFile(
  request: SemrushPositionsConversionRequest,
): SemrushPositionsConversionResult {
  const propertyName = (request.propertyName ?? "").trim();
  if (!propertyName) {
    return {
      ok: false,
      error:
        "No property selected. Pick a property before converting a Semrush Organic Positions export.",
    };
  }

  const fileName = request.fileName?.trim() || "semrush-organic-positions";
  let parsed: SemrushPositionsParsedFile;
  try {
    if (request.base64) {
      const buffer = Buffer.from(request.base64, "base64");
      parsed = parseSemrushPositionsBuffer(fileName, buffer);
    } else if (request.text) {
      parsed = parseSemrushPositionsText(fileName, request.text);
    } else {
      return { ok: false, error: "No file content supplied for the Semrush Organic Positions export." };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "The Semrush Organic Positions file could not be parsed.";
    return { ok: false, error: `Rejected Semrush Organic Positions file "${fileName}": ${message}` };
  }

  const transform = transformSemrushPositions({
    headers: parsed.headers,
    rows: parsed.rows,
  });

  const filename = buildSemrushPositionsFilename(propertyName);
  const workbook = writeSemrushPositionsWorkbook({
    columns: transform.columns,
    rows: transform.rows,
  });

  return {
    ok: true,
    filename,
    workbook,
    parsed,
    columns: transform.columns,
  };
}
