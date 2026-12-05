const ILLEGAL_FILENAME_CHARS = /[\\/:*?"<>|]/g;

export function sanitizePropertyName(name: string): string {
  const cleaned = name
    .replace(ILLEGAL_FILENAME_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");
  return cleaned;
}

export function buildReferringDomainsFilename(propertyName: string): string {
  const safe = sanitizePropertyName(propertyName);
  if (!safe) {
    throw new Error("A property name is required to name the Referring Domains deliverable.");
  }
  return `${safe} - Referring Domains.xlsx`;
}
