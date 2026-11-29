# Golden Evaluation Set v2 (`ml/eval/golden_v2/`)

Expanded v1 release evaluation set targeting **>= 75** `schema_generation` and
**>= 75** `metadata_generation` hand-checked cases (**150+ total**) across diverse
held-out hosts.

> The v1 frozen 52-case set at `ml/eval/golden/cases.jsonl` and its hash in
> `docs/ml/DATA_CARD.md` remain untouched (`npm run ml:golden:check`).

## Current status (WS3 PR 3a)

**Blocked on operator review.** `cases.jsonl` is intentionally still empty and
no held-out input file is committed. No row in this repository has been marked
`humanReviewed: true`; nobody may manufacture a review signature. The partial
gate stays in normal CI, while the strict promotion gate is deliberately red
until an operator supplies and signs off on 75 + 75 cases.

## Hard Invariants

1. **Zero leakage** — no case in `ml/eval/golden_v2/cases.jsonl` may share a
   registrable domain host or `domainHash` with any `train` split row (or with
   `ml/eval/golden/cases.jsonl`). `--strict` now fails closed when the train
   exclusion file is missing, unreadable or malformed.
2. **Human review required (`D-026`)** — every promoted row in `cases.jsonl`
   must have `humanReviewed: true`, a non-empty `reviewedBy` operator id, a
   `reviewedAt` timestamp, `reviewStatus: "approved"` and a clear `note`.
   Candidate rows emitted by `ml/eval/propose_golden_v2.py` carry
   `humanReviewed: false` and `reviewStatus: "pending_human_review"`; they can
   never be auto-promoted.
3. **Strict release coverage** — promoting an adapter requires passing the
   `--strict` threshold of `>= 75` `schema_generation` and `>= 75`
   `metadata_generation` cases.
4. **One case per held-out host** — the proposer de-duplicates registrable
   hosts / domain hashes so coverage cannot be inflated by subpages.

## Review queue workflow

```bash
# 1. Propose held-out unreviewed candidates (writes to gitignored data/build/).
#    The train file must exist; a missing file is an error.
python3 ml/eval/propose_golden_v2.py \
  --in <held-out-or-eval.jsonl> \
  --train-file data/build/sft-v2.jsonl

# 2. Check scaffolding / partial progress (safe in CI).
npm run ml:golden-v2:check

# 3. Operator-only promotion. The operator reviews each case, writes a JSON
#    note map, and explicitly lists approved ids. No AI or auto-review is used.
cat > /tmp/golden-v2-notes.json <<'JSON'
{ "<candidate-id>": "Specific reason this case is correct for its declared checks." }
JSON
npm run ml:golden-v2:promote -- \
  --operator <operator-id> \
  --approved-id <candidate-id> \
  --notes /tmp/golden-v2-notes.json \
  --confirm

# 4. Enforce full 75/75 release gate before any model or serving change.
npm run ml:golden-v2:strict
```

`--force` is required only when intentionally replacing a non-empty
`cases.jsonl`. The promotion helper refuses to run without `--operator`,
`--approved-id`, per-case notes and `--confirm`. It preserves the candidate's
input/output/licence and never changes the frozen v1 set.

## How to turn it on

1. Supply a held-out input file and a real `data/build/sft-v2.jsonl`.
2. Run the proposer; it emits only unreviewed candidates to `data/build/`.
3. An operator reviews candidates and uses `ml:golden-v2:promote` with explicit
   ids, operator id and case-specific notes.
4. `npm run ml:golden-v2:strict` must pass at 75/75 before Experiment A/B.
   Until then, model and serving changes remain blocked.
