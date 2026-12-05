import { parseReferringDomainsFile } from "./parser";
import { mergeReferringDomainRows, filterByAscore, sortReferringDomains } from "./merge";
import { checkDomainsValidity } from "./validity";
import { buildReferringDomainsFilename } from "./filename";
import { buildRemovedCsv, buildSummary, referringDomainsWorkbookToBase64 } from "./writer";
import type { ReferringDomainsRunOutput, RemovedRow, ValidityResult } from "./types";

export interface ReferringDomainsRunInput {
  propertyName: string;
  files: Array<{ name: string; bytes: ArrayBuffer }>;
  ascoreThreshold?: number;
  checkValidity?: boolean;
}

export class ReferringDomainsError extends Error {
  statusCode: number;
  details?: unknown;
  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "ReferringDomainsError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

function isSystemOffline(results: Map<string, ValidityResult>): boolean {
  if (results.size === 0) return false;
  const values = [...results.values()];
  return values.every((r) => {
    if (r.status !== "invalid") return false;
    return /EAI_AGAIN|ENETUNREACH|ENETDOWN|EHOSTUNREACH|network is unreachable|offline|fetch failed|socket hang up/i.test(
      r.reason,
    );
  });
}

export async function runReferringDomainsConversion(
  input: ReferringDomainsRunInput,
): Promise<ReferringDomainsRunOutput> {
  const propertyName = input.propertyName?.trim();
  if (!propertyName) {
    throw new ReferringDomainsError("Select a property before running the Referring Domains converter.", 400);
  }
  if (!input.files?.length) {
    throw new ReferringDomainsError("Upload at least one Semrush Referring Domains CSV/XLSX file.", 400);
  }

  const ascoreThreshold = Number.isFinite(input.ascoreThreshold) ? Number(input.ascoreThreshold) : 6;
  if (ascoreThreshold < 0 || ascoreThreshold > 100) {
    throw new ReferringDomainsError("AScore threshold must be between 0 and 100.", 400);
  }

  const parsedRows = [];
  for (const file of input.files) {
    const parsed = parseReferringDomainsFile(file.name, file.bytes);
    parsedRows.push(...parsed.rows);
  }

  const merged = mergeReferringDomainRows(parsedRows);
  const { kept: aboveThreshold, removed: removedByAscore } = filterByAscore(merged, ascoreThreshold);

  const removed: RemovedRow[] = [...removedByAscore];
  let kept = [...aboveThreshold];
  let unverified = 0;
  let validityChecked = false;
  let removedInvalid = 0;

  const shouldCheck = input.checkValidity !== false;
  if (shouldCheck && kept.length > 0) {
    try {
      const validity = await checkDomainsValidity(kept.map((r) => r.Domain), { concurrency: 5 });
      // If everything looks like a system/network failure, do not silently skip/remove.
      if (isSystemOffline(validity)) {
        validityChecked = false;
        unverified = 0;
      } else {
        validityChecked = true;
        const nextKept = [] as typeof kept;
        for (const row of kept) {
          const result = validity.get(row.Domain.toLowerCase());
          if (!result) {
            // shouldn't happen; treat as unverified but keep
            unverified += 1;
            nextKept.push(row);
            continue;
          }
          if (result.status === "invalid") {
            removedInvalid += 1;
            removed.push({ domain: row.Domain, ascore: row["Domain ascore"], reason: result.reason });
          } else {
            if (result.status === "unverified") unverified += 1;
            nextKept.push(row);
          }
        }
        kept = nextKept;
      }
    } catch (_err) {
      // Do not silently skip: mark as not checked.
      validityChecked = false;
      unverified = kept.length;
    }
  } else {
    validityChecked = false;
  }

  const sorted = sortReferringDomains(kept);
  const filename = buildReferringDomainsFilename(propertyName);
  const summary = buildSummary(
    parsedRows.length,
    merged.length,
    sorted,
    removedByAscore.length,
    removedInvalid,
    unverified,
    validityChecked,
    ascoreThreshold,
  );

  return {
    propertyName,
    filename,
    summary,
    rows: sorted,
    removed,
    xlsxBase64: referringDomainsWorkbookToBase64(sorted),
    removedCsv: buildRemovedCsv(removed),
    generatedAt: new Date().toISOString(),
  };
}
