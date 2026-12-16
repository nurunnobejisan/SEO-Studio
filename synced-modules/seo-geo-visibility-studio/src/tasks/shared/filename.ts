/**
 * Shared filename sanitization and Excel theme utilities across pipeline steps.
 */
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function sanitizePropertyName(propertyName: string, deliverableLabel: string): string {
  const trimmed = propertyName.trim();
  if (!trimmed) {
    throw new Error(`Property name is required to build the ${deliverableLabel} filename.`);
  }

  const sanitized = trimmed
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    // Windows silently drops trailing dots/spaces, which corrupts the file extension.
    .replace(/[. ]+$/g, '');

  if (!sanitized) return 'Property';
  if (WINDOWS_RESERVED_NAMES.test(sanitized)) return `${sanitized} Property`;
  return sanitized;
}

export function buildDeliverableFilename(
  propertyName: string,
  suffix: string,
  ext: 'xlsx' | 'pptx' | 'pdf' = 'xlsx'
): string {
  const sanitized = sanitizePropertyName(propertyName, suffix);
  return `${sanitized} - ${suffix}.${ext}`;
}
