#!/usr/bin/env tsx
/**
 * Generate the unreviewed Bengali/Banglish golden review queue (WS2 PR 2c2).
 *
 * Every row is synthetic (`example.test` hosts only), derives its output from
 * `deterministicBnMetadataJson()` — no AI call — and stays
 * `humanReviewed: false`. An operator must review and sign off before any row
 * can be promoted to a release gate. `--check` verifies the committed file.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deterministicBnMetadataJson } from "../src/core/i18n-seo/localized.ts";

export const BN_CANDIDATES_PATH = path.join(
  process.cwd(),
  "ml/eval/golden_v2/bn/cases.jsonl"
);
const CREATED_AT = "2026-11-29T00:00:00Z";

type Variant = "bn" | "bn-Latn";

interface SyntheticHotel {
  bnName: string;
  bnCity: string;
  latinName: string;
  latinCity: string;
}

/** Generic invented hotels/cities. No client names, URLs, prices or amenities. */
export const SYNTHETIC_BN_HOTELS: readonly SyntheticHotel[] = [
  { bnName: "উদাহরণ হোটেল", bnCity: "ঢাকা", latinName: "Example Hotel", latinCity: "Dhaka" },
  { bnName: "নগর হোটেল", bnCity: "চট্টগ্রাম", latinName: "City Hotel", latinCity: "Chattogram" },
  { bnName: "সাগর হোটেল", bnCity: "কক্সবাজার", latinName: "Sagar Hotel", latinCity: "Coxs Bazar" },
  { bnName: "পাহাড় হোটেল", bnCity: "সিলেট", latinName: "Hill Hotel", latinCity: "Sylhet" },
  { bnName: "গঙ্গা হোটেল", bnCity: "রাজশাহী", latinName: "Ganga Hotel", latinCity: "Rajshahi" },
  { bnName: "রংপুর হোটেল", bnCity: "রংপুর", latinName: "Rangpur Hotel", latinCity: "Rangpur" },
  { bnName: "ময়মনসিংহ হোটেল", bnCity: "ময়মনসিংহ", latinName: "Mymensingh Hotel", latinCity: "Mymensingh" },
  { bnName: "খুলনা হোটেল", bnCity: "খুলনা", latinName: "Khulna Hotel", latinCity: "Khulna" },
  { bnName: "বরিশাল হোটেল", bnCity: "বরিশাল", latinName: "Barishal Hotel", latinCity: "Barishal" },
  { bnName: "কুমিল্লা হোটেল", bnCity: "কুমিল্লা", latinName: "Cumilla Hotel", latinCity: "Cumilla" },
  { bnName: "যশোর হোটেল", bnCity: "যশোর", latinName: "Jessore Hotel", latinCity: "Jessore" },
  { bnName: "নারায়ণগঞ্জ হোটেল", bnCity: "নারায়ণগঞ্জ", latinName: "Narayanganj Hotel", latinCity: "Narayanganj" },
  { bnName: "গাজীপুর হোটেল", bnCity: "গাজীপুর", latinName: "Gazipur Hotel", latinCity: "Gazipur" },
  { bnName: "সিরাজগঞ্জ হোটেল", bnCity: "সিরাজগঞ্জ", latinName: "Sirajganj Hotel", latinCity: "Sirajganj" },
  { bnName: "পাবনা হোটেল", bnCity: "পাবনা", latinName: "Pabna Hotel", latinCity: "Pabna" },
];

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export interface BnCandidateRow {
  id: string;
  task: "metadata_generation_bn";
  input: {
    url: string;
    domainHash: string;
    language: Variant;
    measured: Record<string, unknown>;
  };
  output: unknown;
  provenance: "estimated";
  source: "repo-synthetic";
  licence: "Own";
  synthetic: true;
  split: "eval";
  createdAt: string;
  checks: string[];
  note: string;
  humanReviewed: false;
  reviewStatus: "pending_human_review";
}

export function bnCandidateRows(): BnCandidateRow[] {
  const rows: BnCandidateRow[] = [];
  SYNTHETIC_BN_HOTELS.forEach((hotel, index) => {
    for (const language of ["bn", "bn-Latn"] as const) {
      const n = String(rows.length + 1).padStart(2, "0");
      const host = `bncase${n}.test`;
      const url = `https://${host}/`;
      const propertyName = language === "bn" ? hotel.bnName : hotel.latinName;
      const city = language === "bn" ? hotel.bnCity : hotel.latinCity;
      const json = deterministicBnMetadataJson(
        { propertyName, city },
        language === "bn" ? "bn" : "banglish"
      );
      if (!json) throw new Error(`No deterministic BN copy for ${language} row ${n}`);
      const output = JSON.parse(json) as unknown;
      rows.push({
        id: sha256(`metadata_generation_bn|${host}|${language}|${propertyName}|${city}`),
        task: "metadata_generation_bn",
        input: {
          url,
          domainHash: sha256(host),
          language,
          measured: { propertyName, city },
        },
        output,
        provenance: "estimated",
        source: "repo-synthetic",
        licence: "Own",
        synthetic: true,
        split: "eval",
        createdAt: CREATED_AT,
        checks: ["human_review", "title_budget"],
        note: `Synthetic ${language} candidate from operator-supplied name and city only; awaiting operator review. Pair ${index + 1}.`,
        humanReviewed: false,
        reviewStatus: "pending_human_review",
      });
    }
  });
  return rows;
}

export function renderCandidates(): string {
  return `${bnCandidateRows().map((row) => JSON.stringify(row)).join("\n")}\n`;
}

function main(): void {
  const content = renderCandidates();
  if (process.argv.includes("--check")) {
    const actual = readFileSync(BN_CANDIDATES_PATH, "utf8");
    if (actual !== content) {
      console.error("BN candidate queue is stale — run npm run bn:golden:generate");
      process.exit(1);
    }
    console.log(`BN candidate queue is current (${bnCandidateRows().length} rows).`);
    return;
  }
  mkdirSync(path.dirname(BN_CANDIDATES_PATH), { recursive: true });
  writeFileSync(BN_CANDIDATES_PATH, content);
  console.log(`Wrote ${BN_CANDIDATES_PATH} (${bnCandidateRows().length} unreviewed rows).`);
}

if (process.argv[1]?.endsWith("generate-bn-golden.ts")) main();
