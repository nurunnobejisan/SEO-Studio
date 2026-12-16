/**
 * Shared, case-insensitive property-name matching used to flag the client row
 * in AI Share-of-Voice data coming from spreadsheets, PDFs, and OCR text.
 *
 * Generic hotel words are ignored so that "The Langham" is never mistaken for
 * the client property "The Grand Budapest Hotel".
 */
const NAME_STOPWORDS = new Set([
  'hotel',
  'hotels',
  'resort',
  'resorts',
  'inn',
  'suites',
  'suite',
  'the',
  'and',
  'by',
  'of',
  'at',
  'spa',
  'collection',
  'downtown',
]);

export function propertyNameTokens(propertyName: string): string[] {
  return propertyName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !NAME_STOPWORDS.has(token));
}

/**
 * True when a competitor/hotel label reads as the client property.
 * Requires at least min(2, tokenCount) significant name tokens to match.
 */
export function matchesPropertyName(candidateName: string, propertyName: string): boolean {
  const candidate = candidateName.trim().toLowerCase();
  const prop = propertyName.trim().toLowerCase();
  if (!candidate || !prop) return false;
  if (candidate.includes(prop)) return true;

  const tokens = propertyNameTokens(prop);
  if (tokens.length === 0) return false;

  const matched = tokens.filter((token) => candidate.includes(token)).length;
  return matched >= Math.min(2, tokens.length);
}
