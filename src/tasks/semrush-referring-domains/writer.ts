import * as XLSX from "xlsx";
import type { ReferringDomainRow, ReferringDomainsRunOutput, ReferringDomainsSummary, RemovedRow } from "./types";

export const REFERRING_DOMAINS_HEADERS = [
  "Domain ascore",
  "Domain",
  "Backlinks",
  "IP Address",
  "Country",
  "First seen",
  "Last seen",
] as const;

const HEADER_STYLE = {
  font: { name: "Calibri", bold: true },
};
const BODY_STYLE = {
  font: { name: "Calibri" },
};

function headerCell(value: string) {
  return { v: value, t: "s" as const, s: HEADER_STYLE };
}

function textCell(value: string) {
  return { v: value, t: "s" as const, s: BODY_STYLE };
}

function numberCell(value: number) {
  return { v: value, t: "n" as const, s: BODY_STYLE };
}

export function buildReferringDomainsWorkbook(rows: ReferringDomainRow[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const aoa: unknown[][] = [REFERRING_DOMAINS_HEADERS.map((h) => h)];
  for (const row of rows) {
    aoa.push([
      row["Domain ascore"],
      row.Domain,
      row.Backlinks,
      row["IP Address"],
      row.Country,
      row["First seen"],
      row["Last seen"],
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Apply styles and explicit types.
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1:G1");
  for (let c = range.s.c; c <= range.e.c; c++) {
    const addr = XLSX.utils.encode_cell({ r: 0, c });
    const cell = ws[addr];
    if (cell) ws[addr] = { ...cell, t: "s", s: HEADER_STYLE };
  }
  for (let r = 1; r <= range.e.r; r++) {
    const row = rows[r - 1];
    if (!row) continue;
    const values = [
      numberCell(row["Domain ascore"]),
      textCell(row.Domain),
      numberCell(row.Backlinks),
      textCell(row["IP Address"]),
      textCell(row.Country),
      textCell(row["First seen"]),
      textCell(row["Last seen"]),
    ];
    values.forEach((cell, c) => {
      ws[XLSX.utils.encode_cell({ r, c })] = cell;
    });
  }

  ws["!cols"] = [
    { wch: 11.67 }, // A Domain ascore
    { wch: 23.67 }, // B Domain
    { wch: 10.5 },  // C Backlinks
    { wch: 16 },    // D IP Address
    { wch: 10 },    // E Country
    { wch: 12 },    // F First seen
    { wch: 12 },    // G Last seen
  ];

  XLSX.utils.book_append_sheet(wb, ws, "Data");
  return wb;
}

export function referringDomainsWorkbookToBase64(rows: ReferringDomainRow[]): string {
  const wb = buildReferringDomainsWorkbook(rows);
  // type: "base64" returns base64 string
  return XLSX.write(wb, { bookType: "xlsx", type: "base64", compression: true }) as string;
}

export function buildRemovedCsv(removed: RemovedRow[]): string {
  const escape = (value: unknown) => {
    const s = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [["Domain", "Domain ascore", "Reason"], ...removed.map((r) => [r.domain, String(r.ascore), r.reason])];
  return lines.map((line) => line.map(escape).join(",")).join("\n");
}

export function buildSummary(inputRows: number, mergedRows: number, kept: ReferringDomainRow[], removedByAscore: number, removedInvalid: number, unverified: number, validityChecked: boolean, ascoreThreshold: number): ReferringDomainsSummary {
  const ascores = kept.map((r) => r["Domain ascore"]);
  const bands = { "6-9": 0, "10-29": 0, "30-49": 0, "50+": 0 };
  for (const s of ascores) {
    if (s >= 50) bands["50+"] += 1;
    else if (s >= 30) bands["30-49"] += 1;
    else if (s >= 10) bands["10-29"] += 1;
    else if (s >= 6) bands["6-9"] += 1;
  }
  return {
    inputRows,
    mergedRows,
    keptRows: kept.length,
    removedByAscore,
    removedInvalid,
    unverified,
    validityChecked,
    ascoreThreshold,
    minAscoreKept: ascores.length ? Math.min(...ascores) : null,
    maxAscoreKept: ascores.length ? Math.max(...ascores) : null,
    bands,
  };
}
