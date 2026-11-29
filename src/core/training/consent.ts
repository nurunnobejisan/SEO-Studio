/**
 * Per-property training consent — core rules (v3 WP8).
 *
 * Client-derived rows never enter a training export unless a human has set the
 * property's `trainingConsent` flag to true in-app. Absence of a record, an
 * explicit false (revocation), a malformed record, or a different property id
 * all fail closed. Pure functions only; persistence lives in
 * `src/lib/training/consent-store.ts`.
 */

export const TRAINING_CONSENT_FILE = "training-consent.jsonl";
export const DEFAULT_TRAINING_CONSENT = false;

export interface TrainingConsentRecord {
  propertyId: string;
  trainingConsent: boolean;
  updatedAt: string;
  updatedBy: string;
}

export class TrainingConsentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrainingConsentError";
  }
}

/** A property id is a trimmed, non-empty identifier. Never stored in weights. */
export function normalizePropertyId(value: unknown): string {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id) {
    throw new TrainingConsentError("propertyId is required");
  }
  if (id.length > 256) {
    throw new TrainingConsentError("propertyId must be 256 characters or fewer");
  }
  return id;
}

export function parseTrainingConsentRecord(value: unknown): TrainingConsentRecord {
  if (!value || typeof value !== "object") {
    throw new TrainingConsentError("consent record must be an object");
  }
  const raw = value as Record<string, unknown>;
  const propertyId = normalizePropertyId(raw.propertyId);
  if (typeof raw.trainingConsent !== "boolean") {
    throw new TrainingConsentError(`consent for ${propertyId} must be a boolean`);
  }
  const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt.trim() : "";
  const updatedBy = typeof raw.updatedBy === "string" ? raw.updatedBy.trim() : "";
  if (!updatedAt || !updatedBy) {
    throw new TrainingConsentError(`consent for ${propertyId} needs updatedAt and updatedBy`);
  }
  return { propertyId, trainingConsent: raw.trainingConsent, updatedAt, updatedBy };
}

/**
 * True only when an explicit, current `trainingConsent: true` exists for this
 * exact property. The last record wins, so revocation always beats an older
 * grant even if the file has not been compacted.
 */
export function isTrainingConsented(
  propertyId: unknown,
  records: ReadonlyArray<TrainingConsentRecord>,
): boolean {
  let id: string;
  try {
    id = normalizePropertyId(propertyId);
  } catch {
    return false;
  }
  let consented = DEFAULT_TRAINING_CONSENT;
  for (const record of records) {
    if (record.propertyId === id) {
      consented = record.trainingConsent === true;
    }
  }
  return consented;
}

/** Replace (or append) the current consent decision for one property. */
export function applyTrainingConsent(
  records: ReadonlyArray<TrainingConsentRecord>,
  input: {
    propertyId: unknown;
    trainingConsent: unknown;
    updatedBy: unknown;
    now?: string;
  },
): TrainingConsentRecord[] {
  const propertyId = normalizePropertyId(input.propertyId);
  if (typeof input.trainingConsent !== "boolean") {
    throw new TrainingConsentError("trainingConsent must be a boolean");
  }
  const updatedBy = typeof input.updatedBy === "string" ? input.updatedBy.trim() : "";
  if (!updatedBy) {
    throw new TrainingConsentError("trainingConsent requires an authenticated updatedBy");
  }
  const updatedAt = input.now ?? new Date().toISOString();
  const next: TrainingConsentRecord = { propertyId, trainingConsent: input.trainingConsent, updatedAt, updatedBy };
  return [...records.filter((record) => record.propertyId !== propertyId), next];
}

/**
 * Keep only rows whose property currently has consent. `getPropertyId` returns
 * the property id from a row; a missing or revoked id excludes the row.
 */
export function filterConsentedRows<T>(
  rows: ReadonlyArray<T>,
  getPropertyId: (row: T) => unknown,
  records: ReadonlyArray<TrainingConsentRecord>,
): T[] {
  return rows.filter((row) => isTrainingConsented(getPropertyId(row), records));
}
