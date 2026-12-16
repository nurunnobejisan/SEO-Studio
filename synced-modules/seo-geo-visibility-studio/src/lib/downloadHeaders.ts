/**
 * Builds an attachment Content-Disposition that survives non-ASCII property names.
 * Modern clients use the RFC 5987 filename*, while older ones fall back to ASCII.
 */
export function buildAttachmentContentDisposition(filename: string): string {
  const asciiFallback =
    filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'download';

  const encoded = encodeURIComponent(filename)
    .replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
