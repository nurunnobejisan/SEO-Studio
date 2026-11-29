/**
 * Product identity shared by the app shell and server-rendered exports (issue #27).
 *
 * `BrandMark` re-exports these values, so the PDF header/footer and the UI
 * wordmark read from one source instead of two hard-coded strings. PDF export
 * strings stay ASCII because the built-in Helvetica fonts cannot encode
 * typographic dashes or quotes.
 */
export const PRODUCT_NAME = "SEO & GEO Studio";
export const OWNER_CREDIT = "Nurunnobe Jisan";

export const PDF_EXPORT_HEADER = `${PRODUCT_NAME} - Audit Report`;
export const PDF_EXPORT_FOOTER = `Prepared by ${PRODUCT_NAME} / ${OWNER_CREDIT}`;
