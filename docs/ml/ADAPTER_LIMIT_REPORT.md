# Adapter limit report (generated)

> Do not hand-edit. Regenerate with `python3 ml/eval/build_adapter_limit_report.py`
> and verify with `python3 ml/eval/build_adapter_limit_report.py --check`.

**Decision:** STOP — no measured evidence justifies a model change

A check with no evaluated inputs is `not measured`; `skipped`/`pending` are never
counted as passes. Scores use the task's primary check (`jsonld_valid` for schema,
`title_budget` for metadata); 95% CIs are Wilson score intervals over pass/fail
checks. Promotion stays blocked unless every variant is measured with a matching
golden hash, v1 adapter is worse than frontier with non-overlapping CIs, both have
zero hard-check failures, and latency/cost plus model licence provenance are real.

- Config: `ml/eval/adapter_limit_inputs.json` (sha256 `a13a840f8965150823b2845a02e95f82798b666b0f923747f4edf9f314a8cd50`)
- Golden: `ml/eval/golden_v2/cases.jsonl` (sha256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`, 0 cases)
- Task counts: schema 0, metadata 0 (minimum 75/task)

## Per-task evidence

| Task | Variant | n | Score | 95% CI | Template version | Golden sha256 | Model / licence | Git SHA | Report sha256 |
|---|---|---:|---|---|---|---|---|---|
| `schema_generation` | deterministic | — | not measured | — | not measured | `e3b0c44298fc1c14…` | not measured | not measured | not measured |
| `schema_generation` | v1 adapter | — | not measured | — | not measured | `e3b0c44298fc1c14…` | not measured | not measured | not measured |
| `schema_generation` | frontier | — | not measured | — | not measured | `e3b0c44298fc1c14…` | not measured | not measured | not measured |
| `metadata_generation` | deterministic | — | not measured | — | not measured | `e3b0c44298fc1c14…` | not measured | not measured | not measured |
| `metadata_generation` | v1 adapter | — | not measured | — | not measured | `e3b0c44298fc1c14…` | not measured | not measured | not measured |
| `metadata_generation` | frontier | — | not measured | — | not measured | `e3b0c44298fc1c14…` | not measured | not measured | not measured |

## Latency and cost (measured only)

| Variant | Latency / cost | Source sha256 |
|---|---|---|
| deterministic | not measured | — |
| v1 adapter | not measured | — |
| frontier | not measured | — |

## Hard-check failures

| Task | Variant | grounding / invented_metrics failures |
|---|---|---:|
| `schema_generation` | deterministic | not measured |
| `schema_generation` | v1 adapter | not measured |
| `schema_generation` | frontier | not measured |
| `metadata_generation` | deterministic | not measured |
| `metadata_generation` | v1 adapter | not measured |
| `metadata_generation` | frontier | not measured |

## How to turn it on

1. Promote Golden v2 (`npm run ml:golden-v2:strict`) so the golden file has real
   reviewed cases.
2. Produce three `run_eval.py` reports from the exact same golden file: deterministic,
   v1 adapter and frontier. Put their repo-relative paths in `config.runs`.
3. Add a model/licence manifest per variant in `config.manifests` (with `gitSha`),
   and real latency/cost JSON files in `config.latencyCost`.
4. Regenerate this report and commit it only when the decision is `REVIEW`.
   Until then WS3 stops before Experiment A/B; no model or serving change is allowed.
