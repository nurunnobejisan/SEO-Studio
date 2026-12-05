# Audit report exports

The full-website audit can be downloaded in four formats from the report toolbar
(`Full Website Audit → Export`).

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
  `ALLOW_SIMULATED_DATA=1`), all four formats print an explicit warning.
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
| `src/core/reporting/schema.ts` | Zod validation of submitted reports |
| `src/app/api/audit-report/route.ts` | HTTP endpoint, content types, filenames |

Tests: `tests/reporting.test.ts` (schema, escaping, PDF structure, OOXML package,
file naming, dependency declaration).

## Final SEO/GEO Project Report (DOCX)

Step 1 of the Reporting flow (*Compile deliverables*) turns the saved
dependency deliverables into a Word-compatible file:

```
POST /api/tasks/final-seo-geo-project-report/run
{
  "property": { "name": "…", "brand": "…", "city": "…", "state": "TX", "url": "https://…" },
  "dependencyOutputs": {
    "keyword-research":             { "status": "completed", "output": { } },
    "usp-headline-optimization":    { "status": "completed", "output": { } },
    "site-tech-re-audit-report":    { "status": "completed", "output": { } }
  }
}
```

- **Filename**: `{Property Name} - Final SEO-GEO Project Report.docx` (property
  name sanitised for filesystem characters).
- **Nine sections**: cover, executive summary, deliverables completed, keyword
  research results, USP and headline optimization, technical re-audit, wins,
  outstanding flags, appendix.
- **Source tags**: every claim sourced from a dependency deliverable carries
  `[keyword-research]`, `[usp-headline-optimization]` or
  `[site-tech-re-audit-report]`.
- **No invented data**: anything the dependency outputs do not provide is
  printed as `Data not provided`.
- **Formatting**: Arial 11, bold headings, 1.15 line spacing, 1-inch margins,
  light gray table header rows that repeat across pages, property name in the
  page header, page number and date in the footer, no images.
- **Gates**: the UI keeps the Run button disabled until all three dependencies
  have a `Done` run; the runner independently rejects a request with a missing
  dependency output using `409` and `Final SEO/GEO Project Report blocked: …`.
  The completed run offers **Download DOCX** in run history.

The delivery flow itself is the `FINAL_REPORT_STEPS` config array in
`src/components/pages/FinalReportStepper.tsx`: Step 1 is `ready`, Steps 2–5 are
`coming-soon` and render as disabled buttons that execute nothing. Flipping a
step's `status` to `"ready"` is the only change needed to enable it.

## Semrush Organic Positions workbook

The Tasks page shows a *Semrush Organic Positions* upload panel in every
section whose tasks consume Semrush data (On Page, Off Page, Reporting):

```
POST /api/tasks/semrush-positions/run
{ "propertyName": "…", "fileName": "positions.csv", "base64": "…" }
```

- **Input**: a raw Semrush *Organic Positions* export (`.xlsx`/`.csv`/`.tsv`)
  only — no Semrush API call is made.
- **Output**: `{Property Name} - Organic Positions.xlsx`, one `Sheet1`, Arial 11,
  plain left-aligned headers, exactly `Keyword`, `Position`, `Search Volume`,
  `Keyword Difficulty`, `CPC`, `URL` in that order (column widths C=17.8,
  F=113), clickable underlined black URL hyperlinks, no formulas.
- **Row handling**: every row is kept in its original order — no filtering and
  no de-duplication — and URLs are written exactly as uploaded (including
  `?SEO_id=…`).
- **Missing data**: an expected column that is absent leaves that column blank
  and adds a warning to the response; a missing `Keyword`, `Position` or `URL`
  column rejects the file with `422`.
- **Property required**: conversion is blocked until a property is selected,
  because the output filename is derived from it.
- **Run log**: each conversion is recorded as a `semrush-positions` run, which
  updates *Last run* on Semrush-backed rows and appears in their run history
  with an *Organic Positions* badge.

Tests: `src/tasks/semrush-positions/semrush-positions.test.ts`,
`tests/semrush-positions-api.test.ts`, `tests/semrush-positions-panel.test.ts`,
`tests/final-report-stepper.test.ts`.
