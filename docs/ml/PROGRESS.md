# ML plan — progress

One row per phase. A phase is **done** only when its PR is merged with green CI.
Status values: `not started` · `in progress` · `done`.

| Phase | Title | Status | PR |
|---|---|---|---|
| 0 | Foundations | done | [#3](https://github.com/nurunnobejisan/SEO-Studio/pull/3) |
| 1 | Data registry & datasets | done | [#4](https://github.com/nurunnobejisan/SEO-Studio/pull/4) |
| 2 | Retrieval explainer + classifier | done | [#5](https://github.com/nurunnobejisan/SEO-Studio/pull/5) |
| 3 | LoRA fine-tunes | done | [#7](https://github.com/nurunnobejisan/SEO-Studio/pull/7) |
| 4 | Ship to app & extension | done | [#10](https://github.com/nurunnobejisan/SEO-Studio/pull/10) |
| 5 | First adapter run (playbook, promotion, endpoint eval) | done | [#20](https://github.com/nurunnobejisan/SEO-Studio/pull/20) |
| 6 | Security & routing hardening (`WP1`–`WP4`) | in progress | stacked `ml/wp1`..`ml/wp4` |
| 7 | Rollout flags & tenant RAG isolation (`WP5`–`WP6`) | in progress | stacked `ml/wp5`..`ml/wp6` |
| 8 | Schema-constrained decoding (`WP7`) | in progress | stacked `ml/wp7-constrained-decoding` |
| 9 | Host-split dataset v2 builder (`WP8`) | in progress | stacked `ml/wp8-dataset-v2` |
| 10 | Golden v2 set, GPU runbook & docs (`WP9`–`WP11`) | in progress | stacked `ml/wp9`..`ml/wp11` |
| 11 | GPU baselines & QLoRA training (`0.6B` -> `1.7B` -> `4B`) | not started | — |
| 12 | Golden eval promotion & progressive rollout (`shadow` -> `canary` -> `on`) | not started | — |

---

## Phase 0 — Foundations

**Goal.** A licence registry, an isolated dependency set, a frozen evaluation
set, a record schema, and a validator that fails the build when any of those
drift.

### Deliverables

- [x] `ml/sources.yaml` — licence registry, 17 sources, four `use` values
- [x] `ml/requirements-ml.txt` — pinned, isolated, documented as unverified
- [x] `ml/README.md` — what lives where and the five rules `ml/` obeys
- [x] `schemas/ml-example.ts` + `MlGoldenCaseSchema`, exported to
      `schemas/ml-example.schema.json` / `ml-golden-case.schema.json`
- [x] `scripts/validate-training-data.mjs` extended: ML-task categories,
      `meta.source` / `meta.licence` / `meta.synthetic` required, `avoid` and
      `eval_only` sources rejected from train files, licence disagreement and
      synthetic-measured conflicts rejected
- [x] `scripts/validate-ml-examples.ts` — schema + registry + split rules for
      the structured form
- [x] `ml/eval/golden/cases.jsonl` — **52 cases**, hash-frozen in
      `docs/ml/DATA_CARD.md`, checked by `npm run ml:golden:check`
- [x] `scripts/check-golden-set.ts` — hash, schema, registry, coverage ≥50 and
      all five jobs
- [x] `scripts/ml-label-cli.ts` — runs `rules/` on HTML, emits findings as JSON
      (`provenance: "measured"`); the bridge Python calls
- [x] five env placeholders in `.env.example` and documented in
      `docs/PLATFORM_RUNTIME.md` (SSRF-guarded, fail-closed, no prompt logging)
- [x] `.gitignore` — `data/raw/`, `data/build/`, `ml/**/outputs/`,
      `ml/**/checkpoints/`, `*.safetensors`, `*.gguf`, `*.bin`
- [x] `docs/ml/DECISIONS.md` — 11 decisions with reversal paths

### Gate

- [x] registry reviewed — 17 sources, four `use` values, every licence copied
      from the upstream terms; `avoid`/`eval_only` entries documented with why
- [x] golden set frozen — 52 cases, sha256 `3d951412…6a3a84` in
      `docs/ml/DATA_CARD.md`, enforced by `npm run ml:golden:check`
- [x] CI green — run 45891405087 on `b33c82b`, and run 45929399674 on PR #3

### Evaluation checks (section 9)

These are the checks a golden case may declare. `ml/eval/run_eval.py` refuses
an unknown one.

| Check | Applies to | Pass condition |
|---|---|---|
| `jsonld_valid` | schema_generation | Output parses as JSON-LD and validates against the schema.org type |
| `grounding` | all generation jobs | Every content token in the output traces to `input.text`, `input.measured` or `input.findings` (URLs and closed labels exempt) |
| `invented_metrics` | rag_synthesis, entity_gap_analysis | No ranking, volume, CPC, traffic or citation count unless `provenance: "measured"` |
| `title_budget` | metadata_generation | Title ≤ 60 chars, description ≤ 160, exactly one H1 |
| `classifier_macro_f1` | page_classification | Macro-F1 over the page-type labels, reported with the confusion matrix |
| `explainer_citation` | rag_synthesis | The explanation cites a source URL (from the retrieved set when one is provided) |
| `human_review` | any | Operator signs off; used for release gating, not for scoring |

---

## Phase 1 — Data registry & datasets

**Goal.** A licence-gated pipeline that can collect, extract, clean and card
corpora — stdlib-first so CI can verify it with only the root
`requirements.txt`, with heavy accelerators optional.

### Deliverables

- [x] `ml/registry.py` — Python licence gate reading `ml/sources.json`;
      `require_licence` / `assert_trainable` / `register_example` enforce
      rules 3 and 6 (unknown source, `avoid`/`eval_only` in train, synthetic
      claiming `measured`, synthetic in train, first-party consent + tenantId)
- [x] `scripts/export-ml-sources.ts` + `ml/sources.json` — generated mirror of
      `ml/sources.yaml`; `--check` chained into `npm run train:validate` so the
      two can never drift (D-015)
- [x] `ml/collect/sitemaps.py` — urlset/index parsing, gzip, namespace
      tolerance, duplicate-`<loc>` dedupe; no network (caller fetches)
- [x] `ml/collect/robots.py` — Robots Exclusion Protocol: groups, longest-
      match-wins with ties to `Allow`, `*`/`$` wildcards, `Crawl-delay`
- [x] `ml/collect/commoncrawl.py` — CDX query builder + response parser
      (stdlib; `cdx_toolkit` stays an optional accelerator, D-014)
- [x] `ml/collect/lighthouse.py` — labels from our own Lighthouse runs,
      cross-checked against rules-engine findings; disagreement is discarded
      (rule 2), a missing score is `None`, never `0`
- [x] `ml/extract/markup.py` — JSON-LD / OG / Twitter / meta / headings /
      hreflang; `extruct` preferred, `bs4` fallback, backend recorded
- [x] `ml/extract/text.py` — main-content text; `trafilatura` preferred,
      `bs4` fallback, sentence-boundary truncation, measured word count
- [x] `ml/clean/pii.py` — Python twin of `stripPii` (same patterns,
      same placeholders)
- [x] `ml/clean/normalise.py` — `canonical()` / `contentHash()` twin
- [x] `ml/clean/dedup.py` — deterministic MinHash (blake2b, not `hash()`),
      Jaccard threshold with the score surfaced
- [x] `ml/dataset/wdc.py` — Hotel/LodgingBusiness/Restaurant/FAQPage/
      BreadcrumbList allow-list with a per-pass report
- [x] `ml/dataset/wikidata.py` — entity grounding; `novalue`/`somevalue`
      snaks are "not asserted", never a fact
- [x] `ml/dataset/cards.py` — 17 dataset cards + index rendered from the
      registry; `npm run ml:cards` writes, `--check` gates CI
- [x] PII fix — parenthesized phone numbers (`(503) 555 0123`) were never
      redacted by `stripPii` in `src/core/training/dataset.ts` or by the
      extension vault; fixed on both sides plus the Python twin (D-016),
      with a regression test
- [x] `tests/python/test_ml_{registry,collect,extract,clean,dataset}.py` —
      133 new tests, 185 total in `tests/python`

### Gate

- [x] licence gate fires — `avoid`/`eval_only` blocked from train, synthetic
      blocked from train and from `measured`, first-party requires consent +
      tenantId, unknown sources rejected (covered by the tests above)
- [x] dataset cards in sync — `python3 ml/dataset/cards.py --check` chained
      into `npm run train:validate`
- [x] CI green locally — typecheck, lint, train:validate (5 gates),
      vitest 468/468, lint:seo 10/10, test:seo 67, test:ts 34,
      brain:eval fabrication 0.0000, next build, pytest 185,
      build:extension
- [x] CI green on the PR — run 45934113623 on `add7b45`, merged as `b29868e`

## Phase 2 — Retrieval explainer + classifier

**Goal.** Retrieval that can be explained (every chunk carries its source
URL, every citation traces back) and a page-type classifier that trains and
evaluates inside CI — stdlib-first, licence-gated, fail-closed on the
network path.

### Deliverables

- [x] `ai/rag/embedder.ts` — `HttpEmbedder` (OpenAI-compatible
      `POST {input:[...]}`) behind `EMBEDDINGS_ENDPOINT`, syntactic SSRF
      guard at construction + DNS-aware `safeFetch` per request, redirects
      disabled, vector-width drift refused, bounded LRU text cache;
      `createEmbedderFromEnv` picks it or the offline hashing embedder (D-018)
- [x] `Embedder` / `KnowledgeBase` additive async path — `embedAsync` /
      `embedBatchAsync` / `searchAsync` / `ready()`; sync `search` throws
      under an async embedder instead of returning wrong-space vectors;
      a failed ingest stays sticky until a later upsert succeeds (D-018)
- [x] `src/lib/security/egress.ts` reused for the endpoint (the same
      DNS-aware SSRF guard as crawl targets; no second guard implementation)
- [x] `ml/retrieve/chunk.py` — sentence-aligned chunking, clamped overlap,
      per-chunk `id`/`source`/`url`/`charStart`/`charEnd` so a citation can be
      verified against the original document
- [x] `ml/retrieve/corpus.py` — JSONL corpus behind the licence gate:
      unknown source, `avoid`/`eval_only` in a train split, missing
      attribution on `train_attribution` sources, duplicate ids and non-http
      URLs all rejected; `build_from_html` gates before *and* after extraction
- [x] `ml/retrieve/embed.py` — hashing embedder (blake2b, deterministic across
      processes) + fail-closed `HttpEmbedder` with the same SSRF guard and
      shape/width validation as the TypeScript twin (D-018)
- [x] `ml/retrieve/store.py` — in-memory cosine index with the app's hybrid
      ranking (0.7 embedding + 0.3 keyword), JSON persist, optional pgvector
      export (lazy `psycopg`, D-014)
- [x] `ml/retrieve/classifier.py` — one-vs-rest logistic regression over
      measured-only features (jsonLdTypes / h1Count / booking widget /
      word-count buckets / URL path / hashed text tokens), deterministic
      weights, macro-F1 + confusion matrix, CLI that re-checks the licence
      gate on every row (synthetic and non-trainable sources refused)
- [x] `ml/eval/run_eval.py` — all seven section-9 checks as code; a check
      with no inputs is `skipped`/`pending`, never `passed`; unknown checks
      fail loudly; exit 1 only on a genuine failure; report carries the
      golden sha256 so a run is attributable to the frozen set
- [x] `src/core/brain/index.ts` — explainer prompt now requires citing the
      retrieved chunk's source URL, and `contextText` includes it
- [x] `tests/rag-embedder.test.ts` — 32 tests (SSRF cases, fail-closed
      shapes, cache, sticky failure, async pipeline); `tests/python/
      test_ml_{retrieve,eval}.py` — 93 tests
- [x] D-017, D-018 logged with reversal paths

### Gate

- [x] licence gate fires on corpora and classifier rows — covered by the
      93 new Python tests (unknown/avoid/synthetic/attribution refusals)
- [x] golden set unchanged — sha256 `3d951412...6a3a84`, runner reports
      52 cases / 106 checks, all `skipped` without model outputs
- [x] CI green locally — typecheck, lint, train:validate (5 gates),
      vitest 500/500, lint:seo 10/10, test:seo, test:ts, brain:eval
      fabrication 0.0000, next build, pytest 278, build:extension
- [x] CI green on the PR — run 45939702942 on `9ca9da7`, merged as `da88e73`

## Phase 3 — LoRA fine-tunes

**Merged (PR #7).** `ml/train/` — QLoRA SFT and DPO for
the schema writer, meta writer, audit explainer and GEO gap finder, plus
the golden-set harness that scores them. Qwen3 / Qwen3.5 small,
Apache-2.0. Training itself is operator-side on a GPU box (D-020): what
ships here is everything that must be true *before* a weight is ever
produced.

### Shipped

- [x] `ml/train/errors.py` — `HeavyDepsError` raised lazily so `ml.train`
      stays importable (and testable in CI) with only the root
      `requirements.txt` (D-014)
- [x] `ml/train/config.py` — `BASE_MODELS` allow-list with per-model
      licence (D-019), `SftConfig`/`DpoConfig` validation with
      `trust_remote_code` pinned false, `MIN_REVIEWED_PAIRS_FOR_TRAINING`
      mirrored from the TypeScript exporter (a test asserts no drift)
- [x] `ml/train/dataset.py` — licence-gated SFT assembly: registry gate
      (rule 3), synthetic ban (rule 6), first-party `consent` + `tenantId`
      + reviewed/gold, golden-set content exclusion (eval never trains),
      PII strip, dedupe, and the 2000-pair gate on client-derived sources
      (`blocked` below threshold, `--require-ready` exits 1)
- [x] `ml/train/sft.py` — QLoRA dry-run by default; `--train` lazily
      imports torch/trl/peft; every run manifest records base model +
      licence, data sha256, golden sha256, git sha and hyperparameters —
      and never a score
- [x] `ml/train/dpo.py` — same gates for `prompt/chosen/rejected` pairs,
      plus `chosen == rejected` refused (no preference signal = noise);
      no committed pair corpus (D-020)
- [x] `ml/train/evaluate.py` — deterministic golden-set requests (one per
      case, versioned templates) → generation with base ± adapter →
      `{caseId, output}` rows for `ml/eval/run_eval.py`, so before/after
      numbers in the score log are always runner-produced
- [x] `data/training/unified_seo_*.jsonl` de-branded (268 occurrences) and
      `legacy-brand` added to the validator's hard patterns so the retired
      name can never re-enter training data
- [x] `LoraExample.metadata.consent` carried through
      `buildLoraExample` (additive; older exports stay parseable)
- [x] `tests/python/test_ml_train.py` — 46 tests (config/allow-list,
      every refusal path, gate arithmetic, dry-run manifests, lazy
      heavy-deps errors, request determinism, golden round-trip into
      `run_eval`); **324 Python tests total**
- [x] D-019, D-020, D-021 logged with reversal paths

### Gate

- [x] licence gate fires on every train row — unknown / `avoid` / synthetic
      / first-party-without-consent / golden-leaking rows all refused with
      a recorded reason (covered by the 46 new tests)
- [x] golden set unchanged — sha256 `3d951412...6a3a84` asserted by the
      assembly manifest and the new tests
- [x] no score without `run_eval.py` — trainers write manifests only;
      `evaluate.py` is the sole path from a model to a scored row
- [x] CI green locally — typecheck, lint, train:validate (5 gates),
      vitest 515/516 (the 1 failure is `tests/vault-sync-resilience.test.ts`,
      Task 1.3 work, failing identically on `origin/main` without this branch —
      verified by stash; see D-021), lint:seo 10/10, test:seo, test:ts,
      brain:eval fabrication 0.0000, next build, pytest 324, build:extension
- [x] CI green on the PR — run 45944977507 on `0509253`, merged as `ee4d9db`
- [x] D-021 isolation: worktree `ml-phase-3`, branch cut from
      `origin/main`, no shared history rewritten

## Phase 4 — Ship to app & extension

**Merged (PR #10).** Shipped:

- **`ml/serve/`** — stdlib-only OpenAI-compatible gateway (D-014):
  `registry.py` (alias migration `seo-studio-*` → persisted `seo-studio-*` on
  read, storage never rewritten; servability gate: `ready` only, `unverified`
  needs `--allow-unverified` per D-013) and `server.py` (`/health`,
  `/v1/models`, `/v1/chat/completions`; optional `SERVE_API_KEY` bearer;
  **fail-closed** — no upstream ⇒ `503 upstream_not_configured`, never a
  fabricated completion; `--adapter` lazy-imports heavy deps →
  `HeavyDepsError` without `ml/requirements-ml.txt`; logs ids/latency only,
  never prompts).
- **App** — `src/core/ai/custom-model.ts`: `CUSTOM_MODEL_*` reader +
  OpenAI-shaped call behind the SSRF guard (`isSafeEmbeddingsEndpoint`,
  then DNS-aware `safeFetch` — loopback/private refused). Wired as the
  **first** attempt in `generateClaudeText` with fall-through to the existing
  providers; `getActiveAiProviderLabel` / `isClaudeConfigured` report it;
  router `seo-studio-tuned` descriptor is now guard-aware and owns its tier
  when configured, falling back when the endpoint is unset.
- **Extension copy** — `chrome-extension/src/engine/custom-model-client.ts`
  already routed Auto-Fix / GEO Summary to `CUSTOM_MODEL_*` with rules-engine
  fallback; unchanged.
- **`PageTypeLabel` +7 (D-008)** — `dining`, `spa`, `offers`,
  `meetings_events`, `faq`, `gallery`, `contact` added to
  `src/storage/training-vault.ts` **and** the extension copy;
  `classifyPageType` produces them (specific-URL rules first; `/dining`,
  `/spa`, `/contact` moved from the broader `amenities`/`location` rules —
  URL-classification output for those three shifts, stored records never
  change). Vocabulary now equals `MlPageTypeLabels` (15 labels).
- **Tests** — `tests/custom-model-provider.test.ts` (13),
  `tests/page-type-labels.test.ts` (4), `tests/python/test_ml_serve.py` (20):
  Python **344**, vitest **533/533**.

Local CI: typecheck, next lint, train:validate, lint:seo 10/10, test:ts,
vitest 533/533, brain:eval fabrication 0.0000, test:seo, next build,
build:extension, pytest 344, ruff (new files).

- [x] Local CI green
- [x] CI green on the PR — run 45953114827 on `5c6d813`, merged as `67fa605`
- [x] D-021 isolation: branch cut from `origin/main` in worktree
      `ml-phase-3`, no shared history rewritten (fast-forward merge of
      `origin/main` at `8c7f247`, no force-push)

---

## Phase 5 — First adapter run (playbook, promotion, endpoint eval)

**Merged (PR #20).** Closes the loop between training,
serving and evaluation so the first real GPU run can be executed and
honestly recorded:

- **`docs/ml/GPU_RUNBOOK.md`** — end-to-end operator path: isolated venv +
  pin verification, dataset gates, Kaggle/Colab dry-run → `--train` (< 9 h
  sessions), adapter off-box to `ML_PRIVATE_DATASET_REPO` (never git),
  endpoint-mode evaluation with before/after rows, promotion, app wiring,
  honest score-log recording, rollback, and the never-list.
- **Endpoint generation (D-024)** — `ml/train/evaluate.py --endpoint URL`
  POSTs each frozen golden request to any OpenAI-compatible server (the
  `ml/serve` gateway) at temperature 0, stdlib only: the eval host needs
  **no GPU and no ML deps**. Fail-closed — HTTP/shape/empty failures abort
  naming the case and write no output file; `--generate` (local GPU) stays
  mutually exclusive. `run_eval` reports gain `outputsMeta` (template,
  baseModel, adapter, endpoint, requestedModel — provenance only).
- **Promotion CLI (D-023)** — `python3 -m ml.serve.register` earns
  `status: ready` through an eleven-gate chain (real train run, allow-listed
  base + licence, golden sha agreement across manifest/report/file, data
  sha + rows, adapter named with weights uncommitted, git sha, full 52/52
  coverage, failures ≤ `--allow-failures`, `outputsMeta` cross-check).
  Atomic write with `.bak`, idempotent, `--force` for conflicts, legacy
  entries untouched, `--dry-run` prints the chain.
- **Tests** — `tests/python/test_ml_register.py` (15) and
  `tests/python/test_ml_evaluate_endpoint.py` (12, real stub HTTP server
  incl. end-to-end endpoint → `run_eval` → `outputsMeta`): Python **371**.

Local CI: typecheck, next lint, train:validate, lint:seo, test:ts, vitest,
brain:eval, test:seo, next build, build:extension, pytest 371, ruff (new
files clean; `run_eval`'s three pre-existing SIM/C416 hits unchanged).

- [x] Local CI green
- [x] CI green on the PR — run 45966963618 on `ea6b6d6`, merged as `2a7e0e7`
- [x] D-021 isolation: branch cut from `origin/main` in worktree
      `ml-phase-3`, no shared history rewritten (merged `origin/main` at
      `6a5be86`, no force-push)

---

## Phase 6 — Security & routing hardening (`WP1`–`WP4`, `in progress`)

**Goal.** Lock down operator/LLM endpoints (`WP1`), restrict the v1 adapter to Tier 1 `schema_generation` and `metadata_generation` (`WP2`), gate outputs deterministically with free-chain fallback (`WP3`), and retire deprecated/unverified Gemini 1.5 Flash entries (`WP4`).

### Deliverables

- [x] `src/lib/security/operator.ts` + `src/middleware.ts` + `/api/ai-training` + client & Chrome extension bearer headers (`WP1`)
- [x] `ai/router.ts` (`V1_ADAPTER_TASKS`) + `src/core/claude.ts` task-gated dispatch (`WP2`)
- [x] `schemas/known-schema-types.json` + `src/core/ai/output-gates.ts` single-retry fallback & structured counters (`WP3`)
- [x] `data/models/model_registry.json` (`activeModelId: null`, Gemini 1.5 Flash `retired`) + `ml/serve/registry.py` + `src/core/ai/custom-model.ts` (`WP4`)
- [ ] PRs `#wp1`–`#wp4` merged to `main`

---

## Phase 7 — Rollout flags & tenant RAG isolation (`WP5`–`WP6`, `in progress`)

**Goal.** Keep production traffic on standard providers by default (`AI_ADAPTER_MODE=off`), enable zero-risk shadow comparison and deterministic canary rollouts (`WP5`), and guarantee zero cross-tenant RAG leakage (`WP6`).

### Deliverables

- [x] `src/core/ai/adapter-mode.ts` + `src/core/claude.ts` (`off | shadow | canary | on`, `AI_ADAPTER_CANARY_PCT`, FNV-1a property/request bucketing) (`WP5`)
- [x] `ai/types.ts` + `ai/rag/knowledge-base.ts` + `src/core/brain/index.ts` + `ml/retrieve/` (`propertyId` filtering + `pgvector` `property_id` column/filter) (`WP6`)
- [ ] PRs `#wp5`–`#wp6` merged to `main`

---

## Phase 8 — Schema-constrained decoding (`WP7`, `in progress`)

**Goal.** Export canonical Draft-07 JSON Schemas directly from TypeScript Zod contracts (`schemas/ml-v1-outputs.ts`) and enforce grammar-constrained output decoding via lazy `outlines` in `ml/generate/` and `ml/serve/server.py`.

### Deliverables

- [x] `schemas/ml-schema-generation.schema.json` + `schemas/ml-metadata-generation.schema.json` exported via `npm run export:json-schemas`
- [x] `ml/generate/constrained.py` + `ml/serve/server.py` `task` integration
- [ ] PR `#wp7` merged to `main`

---

## Phase 9 — Host-split dataset v2 builder (`WP8`, `in progress`)

**Goal.** Produce clean, domain-isolated training/eval splits scoped strictly to v1 tasks and clean sources.

### Deliverables

- [x] `ml/train/build_sft.py` (`data/build/sft-v2.jsonl`, `data/build/sft-v2.report.json`, 90/10 host hash split, D-026 human-review filter, `jsonld_valid` + `ml-label-cli.ts` gates, golden host exclusion)
- [x] `ml/train/sft.py` `DEFAULT_DATA` updated to `data/build/sft-v2.jsonl` + `scripts/validate-training-data.mjs` v2 support
- [ ] PR `#wp8` merged to `main`

---

## Phase 10 — Golden v2 set, GPU runbook & docs (`WP9`–`WP11`, `in progress`)

**Goal.** Preserve the frozen 52-case set while scaffolding an expanded held-out v2 benchmark (`75` schema + `75` metadata), candidate proposal tooling, and exact operator runbook instructions.

### Deliverables

- [x] `ml/eval/golden_v2/` + `scripts/check-golden-v2.ts` (`--allow-partial` / `--strict`) + `ml/eval/propose_golden_v2.py` (`WP9`)
- [x] `docs/ml/GPU_RUNBOOK.md` Steps 1–7 commands + temperature-0 ship gates (`WP10`)
- [x] `docs/ml/PROGRESS.md` & `docs/ml/AGENT_LOG.md` updated (`WP11`)
- [ ] Operator review of `>= 75` schema and `>= 75` metadata cases (`humanReviewed: true`)
- [ ] PRs `#wp9`–`#wp11` merged to `main`

---

## Phase 11 — GPU baselines & QLoRA training (`not started`)

**Goal.** Execute `docs/ml/GPU_RUNBOOK.md` Steps 1–4 on Kaggle/Colab (`0.6B` smoke -> `1.7B` baseline -> `4B` candidate, `< 9h`), measure untuned & free-provider baselines at temperature `0`, and upload trained adapter weights to `ML_PRIVATE_DATASET_REPO`.

- [ ] Build real `data/build/sft-v2.jsonl` (`hostOverlapCount: 0`)
- [ ] Measure untuned `Qwen/Qwen3-1.7B` and free-provider baselines via `ml/eval/run_eval.py`
- [ ] Train QLoRA adapter and push to `ML_PRIVATE_DATASET_REPO`

---

## Phase 12 — Golden eval promotion & progressive rollout (`not started`)

**Goal.** Verify ship gates at temperature `0` (`schema`: `jsonld_valid >= 95%`, `invented_metrics = 0`; `metadata`: `title_budget >= 90%`; beats both untuned base and free provider), promote via `ml.serve.register --active`, and roll out `shadow` -> `canary` -> `on`.

- [ ] Pass `ml/eval/run_eval.py` ship gates on both frozen v1 and reviewed v2 golden sets
- [ ] Promote via `python3 -m ml.serve.register --active` (`status: ready`)
- [ ] Complete `AI_ADAPTER_MODE=shadow` -> `canary` -> `on` (`schema_generation` first, `D-029`)

---

## Phase 13 — WS3 PR 3a: golden_v2 review queue (`blocked on review`)

**Goal.** Finish the Golden v2 tooling needed for operator review without
pretending the reviewed benchmark exists. No model, serving or traffic change
is included.

- [x] `scripts/check-golden-v2.ts` fails closed under `--strict` when the train
      exclusion file is missing/unreadable/malformed, and requires a complete
      operator signature (`humanReviewed`, `reviewedBy`, `reviewedAt`,
      `reviewStatus: approved`) before promotion.
- [x] `ml/eval/propose_golden_v2.py` fails closed on a missing train file or
      frozen v1 set, caps candidates at 75/task and keeps one case per held-out
      host.
- [x] `scripts/promote-golden-v2.ts` promotes only explicitly listed candidate
      ids with explicit operator id, timestamp and per-case review notes; it
      refuses implicit promotion and non-empty output overwrites without
      `--force`.
- [x] `ml/eval/golden_v2/README.md` documents the operator-only review queue
      workflow and the strict gate.
- [ ] Operator supplies a held-out input file and a real
      `data/build/sft-v2.jsonl`.
- [ ] Operator reviews/promotes 75 `schema_generation` + 75
      `metadata_generation` cases.
- [ ] `npm run ml:golden-v2:strict` passes at 75/75.
- [ ] WS3 PR 3b evidence report starts only after the strict gate is green.

**Status:** blocked on operator review by design. `ml/eval/golden_v2/cases.jsonl`
stays empty and no row is marked `humanReviewed: true`.

---

## Phase 14 — WS3 PR 3b: adapter-limit evidence report (`blocked on measurements`)

**Goal.** Provide the mandatory evidence artifact before any model change, with
no invented scores, intervals, manifests or latency/cost.

- [x] `ml/eval/build_adapter_limit_report.py` builds `docs/ml/ADAPTER_LIMIT_REPORT.md`
      from `ml/eval/adapter_limit_inputs.json` and real `run_eval.py` reports only.
- [x] Missing/mismatched reports, manifests or latency/cost files fail closed;
      `skipped`/`pending` checks are never counted as passes.
- [x] Per-task deterministic / v1 adapter / frontier rows include n, score, 95%
      Wilson CI, template version, golden hash, model/licence manifest and git SHA.
- [x] `npm run ml:adapter-report:check` is part of `train:validate`.
- [ ] Operator promotes Golden v2 and supplies three real `run_eval.py` reports.
- [ ] Operator supplies model/licence manifests and measured latency/cost files.
- [ ] Regenerated report reaches `REVIEW` and receives operator sign-off before
      Experiment A.

**Status:** `STOP — no measured evidence justifies a model change`. The committed
report contains only `not measured` rows; PRs 3c/3d remain blocked.

---

## Phase 15 — WS3 PR 3c/3d preparation (docs only; blocked)

**Goal.** Record verified Qwen3.5 identity/licence and the operator evidence
checklist without touching model, serving, registry or data code.

- [x] Primary-source check of six Qwen3.5 repos (API commit, card licence,
      `LICENSE` / `README.md` sha256) recorded in
      `docs/ml/WS3_EXPERIMENT_PREP.md`.
- [x] Evidence checklist, 3c/3d runbooks, "How to turn it on" and STOP abort
      rules documented; ADR gap #4 updated.
- [ ] Operator supplies held-out inputs and a real `data/build/sft-v2.jsonl`.
- [ ] Golden v2 promoted at 75/75 with complete human review signatures.
- [ ] Three real `run_eval.py` reports, manifests, latency/cost, a `REVIEW`
      report and operator sign-off.
- [ ] Canary %, D-036 `readyTasks` semantics and Vercel Pro `maxDuration=60`
      signed.

**Status:** docs-only prep complete; PRs 3c/3d remain blocked. No exact base id
is pinned and no model, registry or serving change is included.

---

## Score log

Filled in from Phase 2 onward. Golden-set numbers only — never a number that
was not produced by `ml/eval/run_eval.py`.

| Date | Phase | Model | schema | meta | explainer | classifier | GEO | Notes |
|---|---|---|---|---|---|---|---|---|
| 2026-11-27 | 0 | (baseline — golden set frozen) | — | — | — | — | — | 52 cases, no model run yet |
| 2026-11-27 | 2 | (runner shipped, no model outputs yet) | — | — | — | — | — | 106 checks reported `skipped`, never `passed`; no number until a real run |
| 2026-11-27 | 3 | (training layer shipped, no GPU run yet) | — | — | — | — | — | dry-run manifests only — no adapter trained, so no score exists to report |
| 2026-11-27 | 4 | (serving shipped, no model run yet) | — | — | — | — | — | gateway serves only `ready` registry entries; with no adapter there is nothing to number |
| 2026-11-27 | 5 | (runbook + promotion + endpoint eval shipped, no model run yet) | — | — | — | — | — | score log stays untouched until a real `run_eval` report exists |
| 2026-11-28 | 6–10 | (v1 readiness code & docs on `ml/wp1`..`ml/wp11`, no GPU run yet) | — | — | — | — | — | v1 golden frozen (`52` cases); golden v2 awaiting `75/75` human review; no scores until `run_eval.py` executes |
