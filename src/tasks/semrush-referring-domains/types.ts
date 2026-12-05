export const REFERRING_DOMAINS_COLUMNS = [
  "Domain ascore",
  "Domain",
  "Backlinks",
  "IP Address",
  "Country",
  "First seen",
  "Last seen",
] as const;

export type ReferringDomainsColumn = (typeof REFERRING_DOMAINS_COLUMNS)[number];

export interface ReferringDomainRow {
  "Domain ascore": number;
  Domain: string;
  Backlinks: number;
  "IP Address": string;
  Country: string;
  "First seen": string;
  "Last seen": string;
}

export type ValidityStatus = "valid" | "unverified" | "invalid";

export interface ValidityResult {
  domain: string;
  status: ValidityStatus;
  reason: string;
  httpStatus?: number;
  finalUrl?: string;
}

export interface RemovedRow {
  domain: string;
  ascore: number;
  reason: string;
}

export interface ReferringDomainsSummary {
  inputRows: number;
  mergedRows: number;
  keptRows: number;
  removedByAscore: number;
  removedInvalid: number;
  unverified: number;
  validityChecked: boolean;
  ascoreThreshold: number;
  minAscoreKept: number | null;
  maxAscoreKept: number | null;
  bands: {
    "6-9": number;
    "10-29": number;
    "30-49": number;
    "50+": number;
  };
}

export interface ReferringDomainsRunOutput {
  propertyName: string;
  filename: string;
  summary: ReferringDomainsSummary;
  rows: ReferringDomainRow[];
  removed: RemovedRow[];
  xlsxBase64: string;
  removedCsv: string;
  generatedAt: string;
}
