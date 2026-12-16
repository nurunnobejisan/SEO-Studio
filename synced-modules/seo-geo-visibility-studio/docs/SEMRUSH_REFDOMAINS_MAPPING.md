# Semrush Referring Domains Transformation Mapping (Step 2)

## 1. File Naming Contract
- **Input Pattern:** `*backlinks_refdomains*.{xlsx,csv}` (e.g., `www.marriott.com_en-us_hotels_houwt-residence-inn-houston-westchase-on-westheimer_overview_-backlinks_refdomains.xlsx`)
- **Output Pattern:** `{Selected Property Name} - Referring Domains.xlsx`
- **Example:** `Residence Inn by Marriott Houston Westchase on Westheimer - Referring Domains.xlsx`

## 2. Filtering & Business Rules
1. **Authority Score (`ascore`) Threshold:** Keep ONLY rows where `ascore > 6` (i.e., `>= 7`). Exclude all rows with `ascore <= 6` or non-numeric scores.
2. **Slide 3 Authority Band:** Count active/new valid domains with `20 <= ascore <= 100`.
3. **2025 Lost Referring Domains:**
   - Identify lost domains via `Lost` / `Last seen` date falling in calendar year `2025` (or status = `Lost` with `Last seen` in `2025-01-01`..`2025-12-31`).
   - Route into dedicated `Lost Referring Domains (2025)` tab and select Top 3 by `ascore` for Slide 3.
4. **Live Crawl & Brand-Safety Validation:**
   - Probe `https://{domain}` (fallback `http://{domain}`) with `8000ms` timeout and browser `User-Agent`.
   - Reject domains that fail DNS/TLS, return `404`/`410`/`5xx`, match parked-domain signatures (`hugedomains`, `dan.com`, `sedo`, `godaddy parked`, `domain is for sale`), or match adult/gambling/pharma/malware/link-farm blocklists.
   - Never fabricate metrics; missing optional fields remain blank with a warning logged.

## 3. Workbook Tab & Column Layout
- **Tab: `Referring Domains`** (Active & New, `ascore > 6`, Live & Brand-Safe) — Exact 5 columns: `Domain ascore`, `Domain`, `Backlinks`, `First seen`, `Last seen`. Sorted by `Domain ascore` DESC, `Backlinks` DESC.
- Slide 3 KPIs (`20–100` count, Top 3 New, Top 3 Lost 2025, Progress Analysis narrative) are computed in memory for the Studio summary and 6-slide report.
