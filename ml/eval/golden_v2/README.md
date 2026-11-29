# Golden Evaluation Set v2 (`ml/eval/golden_v2/`)

Expanded v1 release evaluation set targeting **>= 75** `schema_generation` and
**>= 75** `metadata_generation` hand-checked cases (**150+ total**) across diverse
held-out hosts.

> The v1 frozen 52-case set at `ml/eval/golden/cases.jsonl` and its hash in
> `docs/ml/DATA_CARD.md` remain untouched (`npm run ml:golden:check`).

## Hard Invariants

1. **Zero leakage** — no case in `ml/eval/golden_v2/cases.jsonl` may share a
   registrable domain host or `domainHash` with any `train` split row (or with
   `ml/eval/golden/cases.jsonl`). `npm run ml:golden:check` re-checks both
   exclusions at CI time — proposal-time filtering alone is not sufficient.
2. **Human review required (`D-026`, `D-054`)** — every promoted row in
   `cases.jsonl` must have `humanReviewed: true`, a non-empty `reviewedBy`
   operator id, `reviewStatus: "approved"`, and a clear `note`. Candidate rows
   emitted by `ml/eval/propose_golden_v2.py` carry `humanReviewed: false` and
   can never be auto-promoted. The CI checker enforces all three review marks;
   a note mentioning "review" is not evidence of an operator decision.
3. **Strict release coverage** — promoting an adapter requires passing the
   `--strict` threshold of `>= 75` `schema_generation` and `>= 75`
   `metadata_generation` cases:

```bash
# Propose held-out unreviewed candidates (writes to gitignored data/build/)
python3 ml/eval/propose_golden_v2.py --in <held-out-or-eval.jsonl>

# Check scaffolding / partial progress
npx tsx scripts/check-golden-v2.ts --allow-partial

# Enforce full 75/75 release gate before training promotion
npx tsx scripts/check-golden-v2.ts --strict --train-file data/build/sft-v2.jsonl
```

## Tier 2 graduation coverage (v2 WP4 follow-up, D-043)

Tier 2 tasks cannot be promoted just because Tier 1 is measured. The same
checker also requires **>= 25 human-reviewed cases per task** for
`entity_gap_analysis` and `rag_synthesis`, and each such case must declare the
checks its ship gate measures:

| Task | Required checks | Promotion gate (`ml/serve/register.py`) |
|---|---|---|
| `entity_gap_analysis` | `grounding`, `invented_metrics`, `human_review` | grounding (asserted-fact precision) >= 0.80, invented metrics = 0 |
| `rag_synthesis` | `explainer_citation`, `invented_metrics`, `human_review` | citation = 100%, invented metrics = 0 |

`--allow-partial` only downgrades the count shortfall to a warning; missing
check declarations remain errors even during collection. The `human_review`
sample is provenance, not a computed score — no row is approved by code.
