/**
 * Property-based client filename builder for the cleaned Semrush
 * Organic Positions export.
 */

/** Characters that are unsafe in client file names. */
const UNSAFE_FILENAME_CHARS = /[\\/:*?"<>|]/g;

export function sanitizeClientFileName(name: string): string {
  const cleaned = name
    .replace(UNSAFE_FILENAME_CHARS, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned;
}

export function buildSemrushPositionsFilename(
  propertyName: string,
  options?: { suffix?: string },
): string {
  const base = sanitizeClientFileName(propertyName || "Property");
  const cleaned = base || "Property";
  const suffix = options?.suffix ?? "Organic Positions";
  return `${cleaned} - ${suffix}.xlsx`;
}
