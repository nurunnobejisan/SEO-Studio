# Audit report exports

The full-website audit can be downloaded in four formats from the report toolbar
(`Full Website Audit → Export`).

From the audit overview you can now download **HTML**, **PDF**, **CSV** and
**PPTX** with four toolbar buttons; the original **Issue Report**, **Export CSV**
and **Export PDF** controls keep their labels and behaviour.

| Format | Content type | Notes |
|---|---|---|
| HTML | `text/html` | Self-contained, print-ready. Use the browser's **Save as PDF** for pixel-perfect layout. |
| PDF | `application/pdf` | Text-only PDF 1.4 generated in-process (Helvetica, automatic pagination). No external binary. |
| CSV | `text/csv` | Flat `section,metric,value` rows, RFC 4180 quoting. Usable in Excel/Sheets. |
| PPTX | `application/vnd.openxmlformats-officedocument.presentationml.presentation` | Client-ready deck: cover, scorecard, technical, on-page, GSC/keywords, GEO, action plan, provenance. |

## Endpoint

`POST /api/audit-report`

```json
{
  "format": "pdf",
  "report": { "...": "FullWebsiteAuditReport from /api/full-audit" }
}
```

The browser posts back the report it already rendered, so the file matches the
on-screen audit exactly — there is no second crawl and no chance of the export
disagreeing with the dashboard. The payload is validated with
`src/core/reporting/schema.ts` before it reaches a writer; malformed reports get
`400`, generation failures get `500`.

The route is rate-limited with the crawl tier (10 requests/minute per IP) because
PPTX/PDF generation is CPU-heavy.

## Integrity rules

- Every value is copied from the report. Dimensions without a data source are
  exported as `Not available` / `not measured`; they are never replaced with
  placeholders.
- When `dataProvenance.simulated` is true (only possible with
  `ALLOW_SIMULATED_DATA=1`), all four formats print an explicit warning. CSV also
  adds a human-readable `Provenance.warning,simulated,...` row.
- The PPTX "AI visibility / GEO readiness" slide carries its own `Provenance` row:
  `estimated` when provider-derived citation figures are present (they are
  provider estimates, not a measured citation count), otherwise `unavailable —
  no AI engine queried (on-page heuristic only)`. This follows the same
  measured/estimated/unavailable convention as the CSV and provenance slides.
- Every format carries the same legend from `src/core/reporting/provenance.ts`:
  **measured** (copied from the live page or a connected provider), **estimated**
  (documented heuristic, not a measurement), **unavailable** (no source connected,
  never replaced with a guessed number) and **simulated** (synthetic demo data).
  The PPTX cover states this legend instead of claiming all figures are measured.
- The optional `geoAudit` section survives schema validation and is exported as
  provenance-tagged rows (llms.txt, AI crawlers, citability, drift, issue count)
  in all four formats. Older reports without that field are unchanged.
- The PDF draws a branded header/footer from `src/config/brand.ts` into each
  page's existing text stream, so the object layout and xref offsets stay valid;
  body text, CSV quoting and the PPTX package structure are unchanged.
- The PDF deliberately uses a text layout rather than embedding charts so it
  stays dependency-free and reproducible; the HTML file is the design-complete
  alternative.

## Implementation

| File | Responsibility |
|---|---|
| `src/core/reporting/html-report.ts` | Escaped, print-ready HTML |
| `src/core/reporting/pdf-report.ts` | PDF object/xref writer |
| `src/core/reporting/csv-report.ts` | Flat data export |
| `src/core/reporting/pptx-report.ts` | PPTX deck via `pptxgenjs` |
| `src/core/reporting/schema.ts` | Zod validation of submitted reports (including optional `geoAudit`) |
| `src/core/reporting/provenance.ts` | Shared provenance legend and simulated-data warning |
| `src/core/reporting/geo-audit-summary.ts` | Provenance-tagged `geoAudit` rows shared by all writers |
| `src/config/brand.ts` | Brand constants used by the UI wordmark and PDF header/footer |
| `src/app/api/audit-report/route.ts` | HTTP endpoint, content types, filenames |

Tests: `tests/reporting.test.ts` (schema, escaping, PDF structure, OOXML package,
file naming, dependency declaration, provenance legend, `geoAudit` round trip and
additive export buttons).

## Referring Domains converter (Semrush export)

The **Referring Domains Converter** task (`semrush-referring-domains`) accepts one or more raw Semrush "Referring Domains" CSV/XLSX exports and produces a client deliverable named from the selected property:

`{Property Name} - Referring Domains.xlsx`

Rules:
- Required input columns: `Domain ascore`, `Domain` (plus Backlinks, IP Address, Country, First seen, Last seen when present).
- Rows are merged by normalized domain (lowercase/trimmed): `Domain ascore` = max, `Backlinks` = sum, `First seen` = earliest, `Last seen` = latest.
- Only `Domain ascore >= 6` rows are kept by default (configurable).
- Optional server-side website validity check (default on): DNS + HTTPS/HTTP GET (8s timeout) behind the SSRF guard. `valid` and `unverified` (DNS resolves but 401/403/429/503/bot challenge) are kept; `invalid` (DNS failure, timeout/connection error, 404/5xx, non-HTML, near-empty/parked/default page) is removed from the deliverable.
- If validity cannot run (offline/system DNS failure), the run is labelled **Validity not checked** and rows are not silently dropped by the checker.
- Output XLSX: sheet `Data`, columns in Semrush order, Calibri header, widths A 11.67 / B 23.67, dates as `YYYY-MM-DD` text, no formulas.
- A separate removed-log CSV is offered for download (domain, ascore, reason) and is not included in the client deliverable.

## Final SEO/GEO Project Report stepper

The Final SEO/GEO Project Report is a config-driven 5-step flow:
1. **Compile deliverables** (ready) — existing report compile behavior.
2. **Referring domains & backlink summary** (ready) — blocked until a completed Referring Domains run exists for the selected property. Appends a `[referring-domains]`-tagged section with total kept, ascore bands (6-9/10-29/30-49/50+), top 10 domains by ascore, invalid-removed count, and `Data not provided` when no run exists.
3. **Wins and results summary** (coming soon).
4. **Visual deck / PDF** (coming soon).
5. **Client handoff** (coming soon).

Coming-soon steps are visible, aria-disabled, and run nothing. Enabling a step is a one-line status change in `src/tasks/final-seo-geo-project-report/steps.ts`.
