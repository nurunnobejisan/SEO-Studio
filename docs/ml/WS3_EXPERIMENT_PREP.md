# WS3 Experiment A/B preparation (docs only)

Status: **preparation only**. This document adds no model, serving, registry, data or
config change. PRs 3c/3d remain blocked until an operator supplies real evidence.

Current gate (unchanged): `docs/ml/ADAPTER_LIMIT_REPORT.md` says
`STOP — no measured evidence justifies a model change`,
`ml/eval/golden_v2/cases.jsonl` is empty, no held-out input file or real
`data/build/sft-v2.jsonl` is committed, and the 30 Bengali candidates in
`ml/eval/golden_v2/bn/cases.jsonl` are all `humanReviewed: false` /
`pending_human_review`. Nothing here may be read as permission to train, register
or route a model.

## Verified Qwen3.5 identity and licence (identity only)

The old ADR gap "exact `Qwen/Qwen3.5-*` repo id and licence card are unverified"
is closed for the candidates below. This clears provenance only: it **does not**
pin a training base, imply a score, or change `ml/train/config.py`. The repo still
pattern-allows `Qwen/Qwen3.5-*` as `Apache-2.0`; the exact id must be pinned in the
experiment config and run manifest before any GPU run. `trust_remote_code` stays
`false` (`D-019`).

Primary-source check performed 2026-11-29 from each repo's Hugging Face API, card
front matter, and pinned `LICENSE` / `README.md`. All listed repos are public
(`gated: false`) and declare `apache-2.0` in both the API tags and the card.

| HF repo id | API commit sha | Card licence | `LICENSE` sha256 | `README.md` sha256 |
|---|---|---|---|---|
| `Qwen/Qwen3.5-0.8B` | `2fc06364715b967f1860aea9cf38778875588b17` | `apache-2.0` | `bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a` | `87a163af54f32fa608a0f8d3ac67945c53dd2b4a7c96740b3d7fdc28e8458864` |
| `Qwen/Qwen3.5-2B` | `15852e8c16360a2fea060d615a32b45270f8a8fc` | `apache-2.0` | `bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a` | `c0e83a849c776e6fa843d011f023132d942a0f0140d903205bf1c363adad2275` |
| `Qwen/Qwen3.5-4B` | `851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a` | `apache-2.0` | `bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a` | `1406be1b6b8fd8a6545870da516912804756593628a1d0fb0a7965211e82a7bb` |
| `Qwen/Qwen3.5-9B` | `c202236235762e1c871ad0ccb60c8ee5ba337b9a` | `apache-2.0` | `bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a` | `c5f5a8c2dddab69cfbf05279235aa5fddb137939a06539c4c7637aa900fef6d0` |
| `Qwen/Qwen3.5-27B` | `81a287ca484a5e71148f5beb7f367bb5286d70f9` | `apache-2.0` | `50cbab8a892c5f2993b8c7351a99182507472def3b1374558308605d99b86b32` | `124ef747361dc6c19e6fa6c804676ff7d7919133a5260fa5ee4f7826b5b02b63` |
| `Qwen/Qwen3.5-35B-A3B` | `2508b2437e382c605eb0fc52b83f5545960f6b4a` | `apache-2.0` | `bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a` | `a26f6904a39f7203b3a1f2abd9d9c33520f0ace7ca8499edc2368b43f2ef1a40` |

Source pattern for every row:

- API: `https://huggingface.co/api/models/<repo-id>`
- Card: `https://huggingface.co/<repo-id>/raw/main/README.md`
- Licence: `https://huggingface.co/<repo-id>/resolve/<api-sha>/LICENSE`

Notes:

- `Qwen/Qwen3.5-35B-A3B` is the MoE variant (`qwen3_5_moe`); the others are dense
  `qwen3_5`. No serving or quantisation claim follows from this check.
- The 27B licence bytes differ from the other repos. Its card/API still say
  `apache-2.0`, so a run manifest must record **that repo's** licence SHA rather
  than copying another row's hash.
- Vendor benchmark numbers on the cards are not evidence for this project. The
  only acceptable scores come from `ml/eval/run_eval.py` against the promoted
  golden set.

## Evidence checklist — every box before PR 3c

- [ ] **Held-out inputs and training file exist.** Operator supplies a held-out
      JSONL and a real gitignored `data/build/sft-v2.jsonl`. Sources follow
      `ml/sources.yaml`; no client data in training/eval/logs/fixtures.
- [ ] **Candidates, never manufactured reviews.**
      `python3 ml/eval/propose_golden_v2.py --in <held-out> --train-file data/build/sft-v2.jsonl`
      emits only `humanReviewed: false` candidates with zero train/v1 host and
      hash leakage.
- [ ] **Golden v2 promoted by a human.** Operator reviews 75
      `schema_generation` + 75 `metadata_generation` cases, then
      `npm run ml:golden-v2:promote -- --operator <id> --approved-id <id> --notes <file> --confirm`
      and `npm run ml:golden-v2:strict` pass. Frozen v1 stays unchanged
      (`npm run ml:golden:check`); no >1 pt regression; `grounding` /
      `invented_metrics` failures zero and schema `jsonld_valid` 100%.
- [ ] **Bengali queue stays parked.** All 30 BN candidates remain
      `pending_human_review` until a separate operator review; `npm run bn:golden:check`
      passes. `metadata_generation_bn` is Tier 1 but never adapter-eligible.
- [ ] **Three real eval reports.** Deterministic, v1 adapter and frontier outputs
      are produced by `ml/train/evaluate.py` at temperature `0` from the **same**
      promoted golden file, then scored by `python3 ml/eval/run_eval.py`. Each
      report carries the matching `goldenSha256` and a single
      `outputsMeta.templateVersion`; `skipped`/`pending` are never passes.
- [ ] **Provenance manifests.** One manifest per variant with `baseModel.id`,
      `licence`, `gitSha`, data/golden sha256, seeds and `mode: "train"` for the
      real run. For Qwen3.5, pin the exact id and commit from the verified table
      above; keep `trust_remote_code: false`.
- [ ] **Measured latency/cost.** One JSON per variant with all four fields
      required by `build_adapter_limit_report.py`: `p50Ms`, `p95Ms`,
      `costPerRequestUsd`, `source`. No estimates, no placeholders.
- [ ] **Report reaches `REVIEW`.** Point `ml/eval/adapter_limit_inputs.json` at
      the reports/manifests/latency files, then run
      `npm run ml:adapter-report && npm run ml:adapter-report:check`. Acceptance
      requires non-overlapping 95% Wilson CIs, v1 adapter worse than frontier on
      both tasks, zero hard-check failures, and complete provenance. A `STOP`
      report ends WS3 — no model, serving, registry or data change.
- [ ] **Operator sign-off recorded.** `docs/ml/PROGRESS.md` and `CHANGELOG.md`
      record experiment id, exact base id + HF commit, data/golden/report hashes,
      latency/cost source and canary %. No sign-off is implied by this document.
- [ ] **Open decisions signed.** Canary percentage, D-036 `readyTasks` semantics,
      Vercel Pro `maxDuration=60` (Hobby stays `0 3 * * *`), and any Tier 2
      expansion policy. Until signed, defaults remain `off` / `0` / unchanged.

## PR 3c runbook — Experiment A, no traffic impact

1. Keep `AI_ADAPTER_MODE=off` and `V1_ADAPTER_TASKS` exactly
   `["schema_generation", "metadata_generation"]`. No registry or router edit.
2. Write an SftConfig JSON with the pinned verified base id/commit, seeds, and
   the real data/golden hashes from the checklist. Dry-run first (no GPU,
   manifest only):
   `python3 -m ml.train.sft --data data/build/sft-v2.jsonl --config data/build/cfg-<variant>.json`.
3. In the isolated `.venv-ml`, train with `--train` under the existing 9 h
   session cap and per-epoch checkpoints. Never commit weights or `data/build/`.
4. Serve privately, generate outputs with `ml/train/evaluate.py`, and score with
   `ml/eval/run_eval.py`. Add a score-log row only from a real report hash.
5. Abort on any STOP condition: golden hash mismatch, licence mismatch, hard-check
   failure, missing template version, or unmeasured latency/cost.

## PR 3d runbook — Experiment B, serving canary only after sign-off

1. **Shadow.** Register the verified run with
   `python3 -m ml.serve.register --manifest <run>.manifest.json --report <eval>.report.json --dry-run`
   first, then for real. Set `CUSTOM_MODEL_ID` to the registered id,
   `AI_ADAPTER_MODE=shadow`, `AI_ADAPTER_CANARY_PCT=0`. The standard provider
   result is returned; only gate counters/latency are observed. No user-visible
   change.
2. **Canary.** After operator sign-off, set `AI_ADAPTER_MODE=canary` with the
   signed small `AI_ADAPTER_CANARY_PCT`. Bucketing is deterministic by
   `propertyId`/`requestId`; validator failure falls back to the frontier chain.
   No in-memory schedulers, `setInterval`, or unawaited writes; every route stays
   inside the 60 s function budget.
3. **On / readyTasks.** Promotion goes through `ml.serve.register` only. The
   effective gate (`V1_ADAPTER_TASKS` in `src/core/claude.ts`), the registry's
   `readyTasks` semantics (D-036), and validator fallback must agree before an
   `on` state is considered. Tier 2 tasks stay on the frontier chain; moving one
   requires its own measured evidence and signed decision.
4. **Rollback.** Set `AI_ADAPTER_MODE=off`; that alone returns eligible requests
   to the standard chain. After verifying, unset `CUSTOM_MODEL_*` and restore the
   previous `activeModelId` if desired. One-call, no client-site mutation, no
   change to the frozen v1 golden set.

## How to turn it on

1. Supply the operator evidence above until `ADAPTER_LIMIT_REPORT.md` reaches
   `REVIEW` and sign off in `PROGRESS.md` / `CHANGELOG.md`.
2. Pin a verified exact Qwen3.5 id from the table in the experiment config and
   manifest; leave `AI_ADAPTER_MODE=off` until registration is complete.
3. Register with `ml.serve.register`, then verify with
   `AI_ADAPTER_MODE=shadow` and `AI_ADAPTER_CANARY_PCT=0`.
4. Move to a signed small `AI_ADAPTER_CANARY_PCT`; roll back with
   `AI_ADAPTER_MODE=off` (then optionally restore `CUSTOM_MODEL_*` /
   `activeModelId`). No AutoPilot or client-site mutation is part of this path.

Until all of the above is true, the answer to "turn it on" remains: **do not**.
