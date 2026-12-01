# SEO Studio Public Benchmark Candidate Staging (WS4 — Unpublished)

> **Status: `unpublished`** — Built from licence-clean subsets of `ml/eval/golden/cases.jsonl` with **0 `commoncrawl` rows** and **0 client matches** from `src/data/trained-properties.json`. Awaiting explicit operator `humanReviewed` sign-off and repository-split publish decision per `docs/adr/ADR-v4-00-roadmap.md` §6. No publish action exists here.

## Files & Strict Licence Isolation

| File | Licence | Cases |
|---|---|---:|
| `cases.own.jsonl` | Own / CC0 (`repo-synthetic`, `wikidata`) | 21 |
| `cases.cc-by-4.jsonl` | CC BY 4.0 (`google-search-central`, attribution required) | 7 |
| `cases.cc-by-sa-3.jsonl` | CC BY-SA 3.0 (`schemaorg`, kept isolated in its own file) | 5 |
| `excluded.jsonl` | Audit log (`commoncrawl` + `trained-properties.json` matches) | 19 |

## Verification Gate

```bash
npx tsx scripts/build-benchmark.ts --check
```

Fails CI immediately if any `commoncrawl` row, client property match, mixed licence bucket, hash mismatch, or unapproved publish flag appears.
