# Semrush Organic Positions Transformation Mapping (Step 1)

## 1. File Naming Contract
- **Input Pattern:** `*organic.positions*.{xlsx,csv}` or Semrush Organic Research Positions export
- **Output Pattern:** `{Selected Property Name} - Organic Positions.xlsx`

## 2. Exact Output Columns (`Organic Positions` Tab)
Only the following 6 columns are included in the generated `Organic Positions` worksheet:
1. `Keyword`
2. `Position`
3. `Search Volume`
4. `Keyword Difficulty`
5. `CPC`
6. `URL`

## 3. Rules
- Preserve real values from the Semrush export (`Keyword Difficulty` as number, `CPC` as decimal USD, `Search Volume` as integer).
- Never fabricate missing optional fields (`Search Volume`, `Keyword Difficulty`, `CPC`, `URL` remain blank if absent).
- Deduplicate by `Keyword` keeping the best (lowest) `Position`, sorted by `Position` ASC, `Search Volume` DESC.
- Slide 2 summary highlights are computed in memory for the 6-slide report (`topKeywords`).
