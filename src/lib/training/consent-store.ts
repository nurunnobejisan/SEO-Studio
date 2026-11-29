/**
 * Per-property training consent — file-backed store (v3 WP8).
 *
 * The data directory is local/runtime state and is never committed. This store
 * is the only writer of the consent file; training exports read it at export
 * time so revoking a property removes its rows from every future build.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import {
  applyTrainingConsent,
  parseTrainingConsentRecord,
  TRAINING_CONSENT_FILE,
  type TrainingConsentRecord,
} from "../../core/training/consent.ts";
import { seoStudioDataFile } from "../platform/data-dir.ts";

export { TRAINING_CONSENT_FILE } from "../../core/training/consent.ts";

function consentFile(): string {
  return seoStudioDataFile(TRAINING_CONSENT_FILE);
}

async function readRecords(): Promise<TrainingConsentRecord[]> {
  let raw: string;
  try {
    raw = await fs.readFile(consentFile(), "utf8");
  } catch {
    // No file yet: the default for every property is false.
    return [];
  }
  const records: TrainingConsentRecord[] = [];
  const lines = raw.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`consent line ${index + 1} is not valid JSON`);
    }
    records.push(parseTrainingConsentRecord(parsed));
  }
  return records;
}

async function writeRecords(records: TrainingConsentRecord[]): Promise<void> {
  const file = consentFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = records.length ? `${records.map((record) => JSON.stringify(record)).join("\n")}\n` : "";
  await fs.writeFile(file, body, "utf8");
}

/** Read the current consent record per property. Missing properties default to false. */
export async function listTrainingConsents(): Promise<TrainingConsentRecord[]> {
  return readRecords();
}

/**
 * Record a human's explicit per-property decision. `false` is a revocation and
 * is persisted as an explicit denial so an older grant cannot be resurrected.
 */
export async function setTrainingConsent(input: {
  propertyId: unknown;
  trainingConsent: unknown;
  updatedBy: unknown;
  now?: string;
}): Promise<TrainingConsentRecord[]> {
  const next = applyTrainingConsent(await readRecords(), input);
  await writeRecords(next);
  return next;
}
