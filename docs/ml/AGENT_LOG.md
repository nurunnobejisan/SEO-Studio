# SEO-Studio AI SEO Model (v3) — Agent Log

## v3 start — inherited state (step 0)

Base branch: `ml/v2-wp7-serving-hardening` (last v2 branch). v1 is merged into
`main`; **no v2 PR is merged**, so v3 stacks on the v2 tip rather than `main`.
All ten v2 WPs exist on branches (WP4–WP7 were added in follow-up passes); no
WP is missing, although WP7's topology-dependent items remain deferred under
D-042.

| WP group | Branch/PR | Status |
|---|---|---|
| v1 WP1–WP11 | PRs #66–#77, all merged into `main` | merged |
| v2 WP1 review queue | `ml/v2-wp1-review-queue` / #79 | branch only, open |
| v2 WP2 DPO builder | `ml/v2-wp2-dpo-builder` / #82 | branch only, open |
| v2 WP3 readyTasks | `ml/v2-wp3-readytasks` / #84 | branch only, open |
| v2 WP4 Tier 2 slices | `ml/v2-wp4-tier2-slices` / #88 | branch only, open |
| v2 WP5 classifier | `ml/v2-wp5-classifier` / #89 | branch only, open |
| v2 WP6 circuit breaker | `ml/v2-wp6-circuit-breaker` / #90 | branch only, open |
| v2 WP7 serving hardening | `ml/v2-wp7-serving-hardening` / #91 | branch only, open |
| v2 WP8 extension guard | `ml/v2-wp8-extension-guard` / #85 | branch only, open |
| v2 WP9 weekly refresh | `ml/v2-wp9-weekly-refresh` / #86 | branch only, open |
| v2 WP10 model card | `ml/v2-wp10-model-card` / #87 | branch only, open |

`readyTasks` on the v2 tip: `[]` for both registry entries; no entry carries a
measured score. Measured `OutcomeRecord`s: **0** in this checkout (no
`data/outcomes.jsonl` / `outcome-changes.jsonl`; only test fixtures use
`kind: "deployment"`). Nothing is promoted or deployed; `AI_ADAPTER_MODE=off`.
Consequences: WP1/WP4–WP8 are buildable now; WP2/WP3 and any outcome claims
wait for real measured outcomes and stay behind off-by-default flags.

### WP1 — Fix → outcome linkage (`ml/v3-wp1-fix-outcome-linkage`)

Built: optional `FixChain` on `ChangeEvent`, fail-closed `assertDeployedFix()`
for `source: "model"` (requires model call, review, approval and deploy ids),
`buildFixOutcomeView()` grouping by kind/provider/adapter with `insufficient
data` / `after window filling` statuses and a 20-change floor, operator-only
`/api/operator/fix-outcomes`, a settings page, Supabase migration `0007`, and
tests. Decisions D-043–D-045 recorded. No outcomes were invented.

### WP2 — Outcome ranker (`ml/v3-wp2-outcome-ranker`)

Built a de-identified ranker under `ml/judgment/` (allow-listed categorical
features only; recursive refusal of URLs, text, queries, property/tenant ids,
prompts and raw outputs), a stdlib averaged-perceptron trainer, an honest
time-ordered holdout comparison with `judgeOutcomes`, and a minimal TS parity
port under `src/core/judgment/learned.ts`. The TS path is order-only,
`estimated`, and off unless `ML_LEARNED_RANKER=on`; it never removes or
re-scores a rules finding. Model exports are git-ignored. There are still **0**
measured `OutcomeRecord`s, so no model was trained, promoted or deployed; the
CLI refuses the tiny fixture sets. Decisions D-046–D-048 recorded.

### WP3 — GEO citability delta (`ml/v3-wp3-geo-citability-delta`)

Built a pure `computeGeoCitabilityDelta()` in `src/core/outcomes/geo-citability.ts`:
an arithmetic before→after difference of the existing documented on-page
citability heuristic, with component deltas, the same magnitude bands as the WP2
ranker, and hard refusal when an audit is missing, reversed, version-changed or
component-changed. The delta is attached to `OutcomeRecord` as `estimated`
evidence, shown in the operator Fix outcomes table only after the 20-change
sample gate, and explicitly labelled **not** an AI-citation measurement.
Decisions D-049–D-051 recorded. No new score was invented.

### WP4 — Outcome readiness & impact labels (`ml/v3-wp4-outcome-readiness`)

Added a single readiness classifier in `src/core/outcomes/readiness.ts` and
made `measureChange()` return `unavailable` with all deltas removed while the
after-window is still filling. Raw before/after sides are kept for audit, but
no filling or unavailable row can enter `buildFixOutcomeView()`'s effect sample;
legacy rows that still say `measured` with a filling reason are treated as
filling. Effects remain `estimated`, never `measured`. Decisions D-052–D-054
recorded.

### WP5 — Eval-only source gate (`ml/v3-wp5-eval-only-source-gate`)

Closed the source gap in the v3 judgment trainer: `ml/judgment/features.py`
now allows only the `outcomes` source and explicitly refuses `geo-bench` and
`httparchive` (and any unknown source) both per row and in an export envelope.
`load_rows()` checks the envelope before reading rows, and exports record
`source: "outcomes"`. Decisions D-055–D-057 recorded. No benchmark or archive
data was loaded or trained on.

### WP6 — Model-origin approval gate (`ml/v3-wp6-model-origin-approval-gate`)

Added `source` provenance to `FixPatch`; `generateFixPatch()` marks a patch as
`model` if any mutation came from a model call and `deterministic` otherwise.
Model-origin patches are excluded from `autoApply`, `triagePatch().autoDeployable`,
healing auto-pilot, and the platform's direct `autoPilot`/`approveAll` routes at
every risk tier. Only the trusted approval endpoint can set the server-owned
`approvedByOperator` flag on the exact stored patch; `cms/deploy.ts` then allows
that human-approved patch through. Client-supplied approval flags are stripped
from deployment payloads. Decisions D-058–D-060 recorded. No model-generated
fix was deployed, and no approval was self-granted. PR: #131.

### WP7 — Rollback-enforced CMS deploy (`ml/v3-wp7-rollback-enforced-deploy`)

`cms/deploy.ts` is now the only live-write path used by both the platform
gateway and the self-healing pipeline. It records a pre-write snapshot in
`healing/rollback-store.ts` before the first connector mutation and returns the
snapshot id on `DeploymentResult`; gateway history and audit records reuse that
entry instead of creating a second one. Dry runs and queued patches create no
rollback entry and perform no write. Tests use CMS fakes only. Decisions
D-061–D-063 recorded. PR: #133.

### WP8 — Per-property training consent (`ml/v3-wp8-property-training-consent`)

Client-derived content now has one explicit, auditable gate. The pure rules in
`src/core/training/consent.ts` default every property to `trainingConsent:
false`; only a current, explicit `true` decision for the exact property id
passes. `src/lib/training/consent-store.ts` persists each grant/revocation in
runtime-only `data/training-consent.jsonl` (git-ignored), and
`/api/training-consent` accepts changes only from an authenticated non-viewer
principal. `updatedBy` comes from the verified session, never the request body.
The AI Training settings page exposes grant/revoke for an operator-entered
property id and lists the current decisions.

The shadow recorder now carries `propertyId` and the consent snapshot it saw,
but that snapshot is **not** trusted at training time. `exportApproved()`
re-reads the current consent records for every SFT/DPO export, includes the
property id in exported metadata, and drops rows whose consent was revoked
after the human approved them. Python builders (`build_sft.py`, `build_dpo.py`,
`build_classifier.py`, `build_tier2.py`) re-read the same JSONL through
`ml/train/consent.py`; a first-party row without a property id, without a
current grant, or with a malformed consent file is refused. An explicit
revocation therefore removes rows from **future** builds without rewriting old
review decisions.

No consent was granted by the agent, no training row was emitted, and no model
was trained, promoted, or deployed. `data/training-consent.jsonl` is absent from
this checkout, so the gate is closed for every property. Golden/eval-only files
were not changed or used as training data. Decisions D-064–D-068 recorded.

**Tests added/updated:** TS consent rules, store persistence, API auth/actor,
shadow-recorder propagation, export exclusion on missing/revoked consent, and
Python consent parsing plus SFT/DPO/classifier/Tier 2 refusal paths.

**Check results (WP8):**

- `npm run typecheck` — clean
- `npm run lint` — no warnings/errors
- `npm test` — 115 files, **896 tests passed**
- `npm run test:ts` — 27 passed
- `npm run test:seo` — 10 gates + 59 tests passed
- `npm run train:validate` — golden v2 + sources + 17 dataset cards in sync
- `npm run ml:golden:check` — golden set matches frozen hash
- `npm run ml:golden-v2:check` — 0/75 human-reviewed cases (allow-partial)
- `npm run build` — production build succeeds
- `python3 -m pytest tests/python -q` — **535 passed, 1 skipped**
- `ruff check` on touched Python — clean

PR: #135.

### v3 end — closeout (`ml/v3-wp9-v3-end`)

WP9 is used only for this closeout package (`v3 end`); no separate product
work package was recoverable from the recorded v3 scope, so no new product
behavior was invented here. This branch contains documentation only and stacks
on WP8.

#### Status

| Item | Branch / PR | Stacked on | Status |
|---|---|---|---|
| WP1 fix → outcome linkage | `ml/v3-wp1-fix-outcome-linkage` / #117 | `ml/v2-wp7-serving-hardening` | open, unmerged |
| WP2 outcome ranker | `ml/v3-wp2-outcome-ranker` / #121 | WP1 | open, unmerged |
| WP3 GEO citability delta | `ml/v3-wp3-geo-citability-delta` / #123 | WP2 | open, unmerged |
| WP4 outcome readiness | `ml/v3-wp4-outcome-readiness` / #125 | WP3 | open, unmerged |
| WP5 eval-only source gate | `ml/v3-wp5-eval-only-source-gate` / #128 | WP4 | open, unmerged |
| WP6 model-origin approval gate | `ml/v3-wp6-model-origin-approval-gate` / #131 | WP5 | open, unmerged |
| WP7 rollback-enforced deploy | `ml/v3-wp7-rollback-enforced-deploy` / #133 | WP6 | open, unmerged |
| WP8 per-property training consent | `ml/v3-wp8-property-training-consent` / #135 | WP7 | open, unmerged |
| WP9 `v3 end` closeout | `ml/v3-wp9-v3-end` / PR pending | WP8 | documentation only |

No v3 PR was merged, no deploy target was changed, and nothing was pushed to
`main`. No force-push or history rewrite was used.

#### Merge order

Merge sequentially, without reordering:

`#117` → `#121` → `#123` → `#125` → `#128` → `#131` → `#133` → `#135` →
closeout PR.

Each PR has the previous WP branch as its base. If GitHub retargets a stacked
PR when an earlier base is deleted, keep the same order and re-check the diff
before merging; do not merge a later WP first.

#### Checks

Every WP was gated before push with:

`npm run typecheck && npm run lint && npm test && npm run test:ts && npm run test:seo && npm run train:validate && npm run ml:golden:check && npm run ml:golden-v2:check && npm run build`,
`python3 -m pytest tests/python -q`, and `ruff check` on touched Python (using
`/Users/jisanjomadder/Library/Python/3.9/bin/ruff`).

Final cumulative state: typecheck clean; lint clean; `npm test` 115 files /
896 tests; `test:ts` 27 tests; `test:seo` 10 gates + 59 tests;
`train:validate` in sync with 17 dataset cards; both golden checks pass
(golden v2 remains `0/75` human-reviewed under `--allow-partial`); production
build succeeds; Python `535 passed, 1 skipped`; touched-Python ruff clean.
Per-WP counts are recorded in the sections above.

#### Outcome data reality

- Measured `OutcomeRecord`s: **0**. Neither `data/outcomes.jsonl` nor
  `data/outcome-changes.jsonl` exists in this checkout.
- No effect is reported: the 20-measured-change floor is not met, and any
  filling after-window is `unavailable` with deltas removed.
- `data/models/model_registry.json`: `readyTasks: []` for both entries; no
  measured score and no promoted adapter.
- `AI_ADAPTER_MODE` defaults to `off`; the WP2 learned ranker is off unless
  `ML_LEARNED_RANKER=on` and remains order-only / `estimated`.
- No consent decisions exist (`data/training-consent.jsonl` absent), so every
  property defaults to `trainingConsent: false`.
- No weights, embeddings, crawled HTML, outcomes, or tenant rows were added to
  shared assets or commits. No live CMS write, model promotion, or deployment
  was performed by the agent.

#### Waiting on data or a human

- Real measured outcomes plus raw Search Console before/after sides before any
  effect view can leave `insufficient data`.
- A time-ordered holdout that beats `judgeOutcomes` on sign/pairwise ranking
  before the learned ranker may be enabled.
- Explicit in-app per-property consent before any first-party row may enter a
  training export or builder.
- Human approval of exact review rows and exact model-generated patches; no
  auto-pilot, bulk approval, or self-approval may substitute.
- 75/75 human-reviewed golden v2 cases before the strict golden-v2 gate
  passes.
- A human-run GPU job on privately sourced, licence-clean data and a measured
  promotion via `ml.serve.register` before any adapter serves traffic.
- Durable mounted storage or a database for consent decisions in any
  multi-instance deployment.

#### Defaults that shipped

- `trainingConsent: false` for every property; revocation wins over old grants.
- `AI_ADAPTER_MODE=off`; `ML_LEARNED_RANKER=off`; `readyTasks` empty.
- Effects are `estimated`; raw Search Console sides are `measured`; unavailable
  or filling windows show no delta.
- `geo-bench` and `httparchive` are eval-only and never train.
- Model-origin patches are never auto-applied at any risk tier.
- CMS writes require human approval, one shared `deployPatch()` path, and a
  rollback entry before the first write; dry-run/queued patches write nothing.

#### Human next actions

1. Review and merge the PRs in the exact order above.
2. Merge WP8 only after confirming the consent UI/API is reachable by the
   intended operators and that the runtime data dir is durable.
3. Grant consent per property in-app only for properties whose data may be
   used; revoke at any time and confirm future exports exclude those rows.
4. Produce real measured outcomes and wait for the 20-change floor and closed
   after-windows before reading any effect.
5. Have humans review golden v2 candidates, review-queue rows, and each model
   patch; never approve your own generated fix.
6. Pull licence-clean private sources, run the GPU job, and let a human promote
   an adapter only after measured gates pass.
7. Keep `AI_ADAPTER_MODE=off` until a promoted, measured `readyTask` exists.

#### Out-of-scope problems noticed

- Deployed topology (proxy-aware client keys, TLS termination, network
  placement) still lacks a target environment; D-042 records when it can be
  revisited.
- The consent store is a runtime JSONL on `SEO_STUDIO_DATA_DIR`; without a
  durable mount or a future database table, revocations are not shared across
  serverless instances.
- Several `generateClaudeText()` call sites still do not thread a property id
  into shadow capture. They fail closed (`propertyId: null`, consent false),
  but product plumbing is needed before consent grants can affect those rows.
- `/api/review-queue` still checks only authentication where the consent API
  also denies viewers; align role checks if reviewers need stricter RBAC.
- Golden exports remain separate from training consent by design; if product
  wants golden rows to train, a new licence/attribution decision is required.
- No live-traffic impact dashboard exists; WP4's readiness classifier is the
  single gate any future surface must call.

---

# SEO-Studio AI SEO Model (v1) — Agent Log

Running work-package log for v1 adapter readiness.

## WP1 — Operator Auth (`ml/wp1-operator-auth`)
- **Changed**:
  - Created `src/lib/security/operator.ts` (`requireOperator`, `hasOperatorToken`, `requiresOperatorAuth`, `PROTECTED_GET_ROUTE_PREFIXES`).
  - Updated `src/middleware.ts` to enforce `requireOperator` on all non-GET/HEAD/OPTIONS `/api/*` requests and costly/crawl/LLM GET routes (`/api/brain`, `/api/full-audit`, `/api/heading-audit`, `/api/image-audit`, `/api/geo/check`), listing every protected route in comments.
  - Updated `src/app/api/ai-training/route.ts`: fail-closed `401` on `POST`/`PATCH`/`DELETE` when `SEO_STUDIO_API_BEARER_TOKEN` is missing in production/test; `GET` returns counts + provider flags only unless authenticated with a valid Bearer token.
  - Added `getOperatorToken`, `setOperatorToken`, `operatorAuthHeaders`, `apiFetch` in `src/lib/api.ts`; wired `src/lib/platform/client.ts`, all 17 `src/components/*.tsx` callers (plus bearer input in `AiTrainingModal.tsx`), and Chrome extension callers (`SidePanelApp.tsx`, `GeoVisibilityCard.tsx` via `loadExtensionOptions().apiToken`).
  - Documented `SEO_STUDIO_API_BEARER_TOKEN` in `.env.example`.
  - Recorded `D-025` through `D-030` in `docs/ml/DECISIONS.md`.
- **Defaults taken**:
  - Web Crypto SHA-256 + constant-time byte XOR instead of `node:crypto` so `requireOperator` runs inside Next.js Edge Middleware as well as Node routes.
  - Only `NODE_ENV === "development"` bypasses unset token with a warning; `test` and `production` both fail closed (`401`).
- **Remaining**: Proceed to WP2 (`ml/wp2-task-routing`).

## WP2 — Route Model Calls Through `ai/router.ts` (`ml/wp2-task-routing`)
- **Changed**:
  - Exported `V1_ADAPTER_TASKS = ["schema_generation", "metadata_generation"]` and `isV1AdapterTask` in `ai/router.ts` (re-exported in `src/core/claude.ts`).
  - Added optional `task?: TaskKind` to `generateClaudeText`; gated custom-model dispatch on `task` being in `V1_ADAPTER_TASKS` and `classifyTask(task) === "tier1"`. Untagged calls and Tier 2 / other Tier 1 calls skip the custom adapter.
  - Tagged 7 obvious call sites: `schema-markup` (`schema_generation`), `title-meta` (`metadata_generation`), `heading-structure` (`metadata_generation`), `image-optimization` (`alt_text_generation`), `brain` (`rag_synthesis`), `seo-baseline-ai-visibility` (`entity_gap_analysis`), and `keyword-research` (`intent_mapping`).
  - Expanded `tests/custom-model-provider.test.ts` to verify untagged, v1 Tier 1, and Tier 2/non-v1 task routing.
- **Defaults taken**:
  - Untyped/legacy callers (content generation, audit explanations, daily-session agents) remain untagged so they stay safely on the standard provider chain.
- **Remaining**: Proceed to WP3 (`ml/wp3-output-gates`).

## WP3 — Validate Adapter Output, Then Fall Back (`ml/wp3-output-gates`)
- **Changed**:
  - Exported the canonical 47-type Schema.org allow-list to `schemas/known-schema-types.json` and loaded it in both `ml/eval/run_eval.py` and TypeScript.
  - Created `src/core/ai/output-gates.ts` (`gateOutput`) validating `schema_generation` (JSON parse, known `@type`, ungrounded phone/address/price and metric checks) and `metadata_generation` (SERP pixel/char budgets via `validators/serpOptimizer.ts` plus brand check).
  - Updated `src/core/claude.ts` (`generateClaudeText`) to run `gateOutput` on adapter completions, retry once on the standard provider chain on failure, record structured counter metrics (`getAdapterGateCounters`), and never log prompts or outputs.
  - Added `tests/output-gates.test.ts` testing gate pass/fail, fallback routing, shared `KNOWN_SCHEMA_TYPES`, and no-prompt-logging.
- **Defaults taken**:
  - Supports both bare JSON-LD objects/`@graph` and task-wrapped `{ jsonLd }` / `{ rows: [{ proposedTitle, proposedMeta }] }` arrays so real task callers pass without translation glue.
- **Remaining**: Proceed to WP4 (`ml/wp4-registry-retirement`).

## WP4 — Registry Hygiene (`ml/wp4-registry-retirement`)
- **Changed**:
  - Updated `data/models/model_registry.json`: set `"activeModelId": null` and marked both legacy `gemini-1.5-flash-002` entries `"status": "retired"` under D-028.
  - Updated `ml/serve/registry.py` (`REGISTRY_STATUSES`, explicit refusal of `"retired"` even when `--allow-unverified` is passed).
  - Added `isRegistryModelSelectable` to `src/core/ai/custom-model.ts`, blocking retired Gemini 1.5 Flash IDs and any registry entry whose status is not `"ready"` in both `isCustomModelConfigured` and `callCustomModel`.
  - Updated `tests/python/test_model_registry_benchmark_labels.py`, `tests/python/test_ml_serve.py`, and `tests/custom-model-provider.test.ts` with retirement & non-ready refusal tests.
- **Defaults taken**:
  - Custom model IDs not listed in `data/models/model_registry.json` (excluding `gemini-1.5-flash*`) remain allowed when explicitly configured by env vars so pre-registration smoke tests keep working.
- **Remaining**: Proceed to WP5 (`ml/wp5-adapter-modes`).

## WP5 — Adapter Mode Flag & Shadow/Canary Modes (`ml/wp5-adapter-modes`)
- **Changed**:
  - Created `src/core/ai/adapter-mode.ts` (`AdapterMode = "off" | "shadow" | "canary" | "on"`, defaulting to `"off"`, plus `getAdapterCanaryPct`, FNV-1a `computeCanaryBucket`, and `shouldRouteCanary`).
  - Updated `src/core/claude.ts` (`generateClaudeText` accepting optional `propertyId` and `requestId`): implements `off`, `shadow` (concurrent adapter + standard execution via `Promise.allSettled`, always returns standard response, records gate & latency metrics without prompt/output logging), `canary` (deterministic split on `propertyId || requestId || "anonymous"`), and `on`. Updated `isClaudeConfigured` / `getActiveAiProviderLabel` accordingly.
  - Updated `schema-markup`, `title-meta`, and `heading-structure` tasks to pass `propertyId` and `brand` into `callClaude`.
  - Documented `AI_ADAPTER_MODE` and `AI_ADAPTER_CANARY_PCT` in `.env.example`, `docs/PLATFORM_RUNTIME.md`, and `D-031` in `docs/ml/DECISIONS.md`.
  - Updated `tests/custom-model-provider.test.ts` and `tests/output-gates.test.ts` for explicit `AI_ADAPTER_MODE=on` and added full rollout mode coverage (`off`, `shadow`, `canary`, `on`).
- **Defaults taken**:
  - Unset/unknown `AI_ADAPTER_MODE` fails conservatively to `"off"` (`D-031`), and missing seed falls back to `"anonymous"` so canary bucketing remains deterministic.
- **Remaining**: Proceed to WP6 (`ml/wp6-retrieval-isolation`).

## WP6 — Per-Client Retrieval Isolation (`ml/wp6-retrieval-isolation`)
- **Changed**:
  - Added optional `propertyId?: string` to `RagChunk`, `KnowledgeBaseSearchOptions`, and `ChunkDocumentInput` (`ai/types.ts`, `ai/rag/knowledge-base.ts`). Queries scoped to `propertyId` see only shared docs + that client's chunks; unscoped queries see shared docs only.
  - Updated `BrainRequest` / `runBrain` (`src/core/brain/index.ts`) and `/api/brain` (`src/app/api/brain/route.ts`) to forward optional `propertyId` into RAG lookup cleanly.
  - Added matching `property_id` isolation in `ml/retrieve/chunk.py` (`chunk_document`), `ml/retrieve/corpus.py` (`build_from_html`), and `ml/retrieve/store.py` (`VectorStore.search`/`search_text`, `PGVECTOR_DDL` `property_id` column + index, `export_rows`, `write_pgvector`, `pgvector_where_clause`).
  - Added `tests/rag-isolation.test.ts` and Python isolation tests in `tests/python/test_ml_retrieve.py`.
- **Defaults taken**:
  - Chunks with missing/empty `propertyId` are treated as shared public docs (`Google Search Central`, `schema.org`), while any non-empty `propertyId` stays strictly tenant-scoped.
- **Remaining**: Proceed to WP7 (`ml/wp7-constrained-decoding`).

## WP7 — Constrained Decoding Schema & `ml/generate/` (`ml/wp7-constrained-decoding`)
- **Changed**:
  - Defined `SchemaGenerationAnswerSchema` and `MetadataGenerationAnswerSchema` in `schemas/ml-v1-outputs.ts` reusing `schemas/known-schema-types.json` and `schemaMarkupItemSchema`.
  - Updated `scripts/export-json-schemas.ts` to export self-contained Draft-07 JSON Schemas (`schemas/ml-schema-generation.schema.json` and `schemas/ml-metadata-generation.schema.json`).
  - Created `ml/generate/` (`constrained.py`, `__init__.py`) loading the exported JSON Schemas directly (`load_task_json_schema`, `build_json_schema_response_format`, `generate_structured`) with lazy `outlines` import raising `HeavyDepsError` when absent.
  - Wired optional `task` support (`schema_generation`, `metadata_generation`) into `ml/serve/server.py` (`ModelGateway.chat`) to constrain local adapter generation via `ml/generate` and attach OpenAI-compatible `response_format` when forwarding to `--upstream`.
  - Added `tests/python/test_ml_generate.py` and `tests/ml-schema-exports.test.ts`.
- **Defaults taken**:
  - Inline `$refStrategy: "none"` for the two v1 decoding schemas so downstream constrained generators receive self-contained schemas without local `$ref` resolution.
- **Remaining**: Proceed to WP8 (`ml/wp8-dataset-v2`).

## WP8 — Host-Split Dataset Builder v2 (`ml/wp8-dataset-v2`)
- **Changed**:
  - Created `ml/train/build_sft.py` writing gitignored `data/build/sft-v2.jsonl` + `data/build/sft-v2.report.json`.
  - Restricted jobs strictly to `schema_generation` (`wdc-2024`, `wdc-tables-2023`, `vault`, `patches`, `triples` passing `jsonld_valid` and `scripts/ml-label-cli.ts` clean validation when HTML is present) and `metadata_generation` (`vault`, `patches`, `triples` only — no Common Crawl or Lighthouse).
  - Refuses `synthetic: true` and `repo-synthetic` rows lacking explicit human review marks (`D-026`), strips PII, enforces 90/10 deterministic host-hash splits with zero host overlap, and excludes frozen golden-set hosts.
  - Updated `ml/train/sft.py` `DEFAULT_DATA` to `data/build/sft-v2.jsonl` and extended `scripts/validate-training-data.mjs` (`npm run train:validate`) to validate `data/build/sft-v2.jsonl` automatically when present.
  - Added `tests/python/test_ml_build_sft.py` verifying source gates, synthetic/review rejection, host isolation, golden exclusion, report counts, and JS validator roundtrip.
- **Defaults taken**:
  - Normalized registrable hosts collapse `www.` and multi-label subdomains (handling common 2-level public suffixes) into one `hostHash` per domain so subpages share the same split.
- **Remaining**: Proceed to WP9 (`ml/wp9-golden-v2`).

## WP9 — Golden Set v2 Scaffolding & Candidate CLI (`ml/wp9-golden-v2`)
- **Changed**:
  - Kept the frozen 52-case `ml/eval/golden/cases.jsonl` and its `docs/ml/DATA_CARD.md` hash untouched.
  - Created `ml/eval/golden_v2/README.md` + `ml/eval/golden_v2/cases.jsonl` targeting `>= 75` `schema_generation` and `>= 75` `metadata_generation` human-reviewed cases on held-out hosts.
  - Created `scripts/check-golden-v2.ts` (`evaluateGoldenV2`) enforcing `MlGoldenCaseSchema`, `humanReviewed: true`, licence/registry parity, zero host/hash overlap with train split, and `--strict` 75/75 coverage (wired `--allow-partial` into `npm run train:validate` and added `ml:golden-v2:check` / `ml:golden-v2:propose` scripts to `package.json`).
  - Created `ml/eval/propose_golden_v2.py` to generate unreviewed (`humanReviewed: false`) candidates strictly excluding training & frozen golden hosts.
  - Added `tests/golden-v2-check.test.ts` and `tests/python/test_ml_golden_v2.py`.
- **Defaults taken**:
  - Scaffolding starts `ml/eval/golden_v2/cases.jsonl` empty (`--allow-partial` in CI `train:validate`) rather than committing unreviewed or fabricated rows, while `--strict` blocks promotion until `75` schema + `75` metadata human-reviewed cases exist.
- **Remaining**: Proceed to WP10 (`ml/wp10-gpu-runbook`).

## WP10 — Update `docs/ml/GPU_RUNBOOK.md` (`ml/wp10-gpu-runbook`)
- **Changed**:
  - Updated `docs/ml/GPU_RUNBOOK.md` with exact copy-paste v1 commands across Steps 1–7 (`ml.train.build_sft`, baseline `ml.train.evaluate --endpoint` comparisons against untuned `Qwen/Qwen3-1.7B` and current free provider at temperature 0, QLoRA `0.6B -> 1.7B -> 4B` `< 9h` runs, private HF upload via `ML_PRIVATE_DATASET_REPO`, 11-gate `ml.serve.register` promotion, `shadow -> canary -> on` progressive app rollout via `AI_ADAPTER_MODE`/`AI_ADAPTER_CANARY_PCT`, and instant rollback).
  - Documented mandatory v1 ship gates (`schema`: `jsonld_valid >= 95%`, `invented_metrics = 0`; `metadata`: `title_budget >= 90%`; beat both untuned base and free provider).
- **Defaults taken**:
  - Aligned config paths cleanly to `ml/train/config.py`'s real defaults (`ml/train/outputs/<runId>/adapter`, `data/build/sft-v2.jsonl`, `data/build/sft-v2.report.json`).
- **Remaining**: Proceed to WP11 (`ml/wp11-progress-docs`).

## WP11 — Progress Docs & Final Readiness Summary (`ml/wp11-progress-docs`)
- **Changed**:
  - Updated `docs/ml/PROGRESS.md` with Phases 6–12 tracking (`in progress` for pending stacked PRs `WP1`–`WP11`, `not started` for operator GPU training and production rollout; no fabricated score numbers).
  - Finalized `docs/ml/AGENT_LOG.md` with the 5 readiness summary blocks below.

### 1. What Changed Across WP1–WP11
- `ml/wp1-operator-auth`: Edge + Node Web Crypto constant-time bearer auth (`src/lib/security/operator.ts`), middleware protection on all API writes + costly GET routes (`src/middleware.ts`), redacted unauthenticated GET `/api/ai-training`, client + Chrome extension bearer forwarding.
- `ml/wp2-task-routing`: Strict v1 adapter scope (`V1_ADAPTER_TASKS = ["schema_generation", "metadata_generation"]` in `ai/router.ts`), optional `task` wiring in `generateClaudeText` and 7 obvious task callers; Tier 2 and untagged prompts stay off the adapter.
- `ml/wp3-output-gates`: Canonical `schemas/known-schema-types.json` shared between `ml/eval/run_eval.py` and `src/core/ai/output-gates.ts` (`gateOutput`), single retry fallback on standard/free chain, counter metrics without prompt/output logging.
- `ml/wp4-registry-retirement`: Retired Gemini 1.5 Flash entries (`activeModelId: null`, `"status": "retired"` in `data/models/model_registry.json`), enforced non-servable rejection in `ml/serve/registry.py` and `isRegistryModelSelectable` in `src/core/ai/custom-model.ts`.
- `ml/wp5-adapter-modes`: Added `AI_ADAPTER_MODE=off|shadow|canary|on` (default `off`) and `AI_ADAPTER_CANARY_PCT` (default `0`) in `src/core/ai/adapter-mode.ts` and `src/core/claude.ts` (concurrent shadow evaluation, deterministic FNV-1a bucketing by `propertyId`/`requestId`), documented in `.env.example`, `docs/PLATFORM_RUNTIME.md`, and `D-031`.
- `ml/wp6-retrieval-isolation`: Enforced optional `propertyId` tenant scoping across TypeScript (`ai/types.ts`, `ai/rag/knowledge-base.ts`, `src/core/brain/index.ts`, `/api/brain`) and Python (`ml/retrieve/chunk.py`, `ml/retrieve/corpus.py`, `ml/retrieve/store.py` including `PGVECTOR_DDL` + `pgvector_where_clause`).
- `ml/wp7-constrained-decoding`: Added `schemas/ml-v1-outputs.ts` exported to `ml-schema-generation.schema.json` and `ml-metadata-generation.schema.json`, lazy-`outlines` `ml/generate/constrained.py`, and `ml/serve/server.py` `task` integration.
- `ml/wp8-dataset-v2`: Created `ml/train/build_sft.py` producing gitignored `data/build/sft-v2.jsonl` + `data/build/sft-v2.report.json` with source allow-lists per v1 job, D-026 human-review checks, deterministic 90/10 host-hash isolation, golden-host exclusion, `sft.py` default update, and `validate-training-data.mjs` v2 support.
- `ml/wp9-golden-v2`: Preserved frozen v1 golden set; scaffolded `ml/eval/golden_v2/` (`75` schema + `75` metadata target), `scripts/check-golden-v2.ts` (`--allow-partial` / `--strict`), and `ml/eval/propose_golden_v2.py` (`humanReviewed: false` candidate generator).
- `ml/wp10-gpu-runbook`: Updated `docs/ml/GPU_RUNBOOK.md` with Steps 1–7 commands and temperature-0 ship gates.
- `ml/wp11-progress-docs`: Updated `docs/ml/PROGRESS.md` Phases 6–12 and finalized this log.

### 2. Defaults & Architectural Decisions
- Recorded `D-025` through `D-031` in `docs/ml/DECISIONS.md` (strict `V1_ADAPTER_TASKS`, D-026 human review requirement for synthetic rows, Qwen3 0.6B->1.7B->4B progression, Gemini 1.5 Flash retirement, schema-first rollout order, Web Crypto Edge+Node operator guard, and `AI_ADAPTER_MODE=off` safe default).

### 3. Human Operator Action Items (Before Shipping v1 Model)
1. Review and merge stacked PRs `ml/wp1`..`ml/wp11` in exact branch order (`main <- wp1 <- wp2 ... <- wp11`).
2. Configure `SEO_STUDIO_API_BEARER_TOKEN` in Vercel production env (and operator browser/extension storage) plus confirm Vercel Deployment Protection settings on preview deployments.
3. Populate and manually review `ml/eval/golden_v2/cases.jsonl` (`humanReviewed: true`, `>= 75` schema + `>= 75` metadata on held-out hosts) and verify with `npx tsx scripts/check-golden-v2.ts --strict`.
4. Follow `docs/ml/GPU_RUNBOOK.md` Steps 1–5 on Kaggle/Colab (`ml.train.build_sft`, baseline `evaluate --endpoint`, QLoRA training `< 9h`, private HF upload, `run_eval.py` ship gates, `ml.serve.register --active`).
5. Enable `CUSTOM_MODEL_*` + start with `AI_ADAPTER_MODE=shadow`, verify gate telemetry, then progress `canary` -> `on` (`schema_generation` first).

### 4. Known Scope Boundaries
- No GPU training (`torch`, `transformers`, `peft`, `trl`, `unsloth`, `outlines`, `psycopg`) ran locally; heavy ML paths remain cleanly gated behind `HeavyDepsError` / `RuntimeError`.
- `ruff` CLI is unavailable in local PATH; Python modules conform to stdlib-only CI constraints (`D-014`).
- Frozen `ml/eval/golden/cases.jsonl` (`52` cases) and `ml/sources.yaml` (`use:` / `feeds:`) remain completely untouched.

### 5. Status
- **Ready for stacked GitHub PR creation (`ml/wp1-operator-auth`..`ml/wp11-progress-docs`) and final full-suite verification.**

---

# SEO-Studio AI SEO Model (v2) — Agent Log

## v2 start — 2026-11-29

### Step 0 — what v1 actually finished

All eleven v1 work packages are **merged to `main`** (see the v1 log above;
branches `ml/wp1`…`ml/wp11` arrived via stacked PRs; PR #78 restored files
dropped during rebases). Verified on `origin/main` at `06ad170`:

| v1 capability | Status | Where |
|---|---|---|
| Operator auth | merged | D-030: `requireOperator` in `src/lib/security/operator.ts`, fail-closed bearer guard |
| Task routing through `ai/router.ts` | merged | `routeTask`, tiers, `V1_ADAPTER_TASKS` scope (D-025) |
| Output gates with fallback | merged | `src/core/ai/output-gates.ts` (`gateOutput`), wired into `generateClaudeText` |
| `AI_ADAPTER_MODE` (off/shadow/canary/on) | merged | D-031: `src/core/ai/adapter-mode.ts` + `src/core/claude.ts`, default `off` |
| Per-client retrieval isolation | merged | `ml/retrieve/*` tenant scoping, `tests/rag-isolation.test.ts` |
| `ml/generate/` | merged | WP7: `ml/generate/constrained.py` (lazy `outlines`), decoding schemas in `schemas/ml-v1-outputs.ts` |
| Dataset v2 builder | merged | WP8: `ml/train/build_sft.py` (host split, source gates, report) |
| Golden v2 scaffolding | merged | WP9: `ml/eval/golden_v2/cases.jsonl` (75+75 candidates, `humanReviewed: false`), `scripts/check-golden-v2.ts` |
| GPU runbook | merged | WP10: `docs/ml/GPU_RUNBOOK.md` (v1 commands, ship gates, rollout) |
| Serving + promotion | merged | `ml/serve/server.py`, `ml/serve/register.py` (11-gate chain), `ml/serve/registry.py` |
| Endpoint evaluation | merged | `ml/train/evaluate.py --endpoint`, `ml/eval/run_eval.py` |
| DPO trainer (gates) | merged | `ml/train/dpo.py` — no pair **builder** yet (v2 WP2 adds it) |

Adapter reality:

* **No adapter has `status: ready`.** Both registry entries are retired
  (D-028); only QLoRA runs promoted via `ml.serve.register` may hold `ready`.
* **No measured scores exist.** The score log has no numeric row — no GPU run
  has happened. Nothing was fabricated.
* Golden v2's 150 candidate cases and the teacher triples have **no
  human-approved rows yet** (`humanReviewed: false` by design until an
  operator decides).

### Consequences for this run

Base branch: `main`. Branches stacked `ml/v2-wp1-*` onward. Every
`[needs measured adapter]` code path ships behind flags defaulting to off,
tested with stubs; no result is faked.

### Scoping note (honest)

This run implements WP1 (review queue), WP2 (DPO builder), WP3 (readyTasks),
WP8 (extension guard), WP9 (weekly refresh) and WP10 (model card template +
proposal). WP4 (Tier 2 slices), WP5 (classifier training), WP6 (monitoring +
circuit breaker) and WP7 (serving hardening) are **not started** here; the
"v2 end" section records them as missing with reasons.

---

## WP1 — Human review queue (branch `ml/v2-wp1-review-queue`, PR #79)

Built this run:

- **Core** `src/core/review/queue.ts` — row/decision types and the pure
  invariants: a decision requires an authenticated reviewer; decisions are
  immutable; a rejected row is never train-eligible; `edit_and_approve` keeps
  the original candidate output as `originalOutput` provenance.
- **Store** `src/lib/review/store.ts` — JSONL store in the app's data
  directory (D-033); idempotent `syncQueue` ingests raw-tier teacher triples
  plus the `ml-review/golden-candidates.jsonl` and
  `ml-review/shadow-disagreements.jsonl` producer files; `recordDecision`
  mirrors an approve into the triple store (`reviewed` tier, D-034);
  `exportApproved` emits the three consumer formats (sft chat rows, dpo
  preference pairs, golden-v2 cases with deterministic 64-hex ids).
- **API** `src/app/api/review-queue` — operator-only GET (snapshot + export)
  and POST (approve / edit-and-approve / reject, optional reason). No auth →
  401 on every handler; only these handlers set `reviewed: true`.
- **Page** `/settings/ai-training/review` (`ReviewQueueClient`) inside the
  Train AI area, linked from the AI Training page for operators.
- **Migration** `supabase/migrations/0006_ml_review_queue.sql` (mirror table,
  D-033).
- **Tests** `tests/review-queue.test.ts` — 17 passing: auth 401s, immutable
  decisions, anonymous refusal, reject-never-trains (all three exports empty,
  triple stays `raw`), edit provenance, format exports, producer sync
  idempotence.

Notes: shadow-disagreement producer rows are consumed here but written by
WP3; until then that queue is empty by design. No review row was approved in
this run — approvals are human actions only.

---
## WP2 — DPO data + feedback loop (branch `ml/v2-wp2-dpo-builder`)

Built this run:

- **`ml/train/build_dpo.py`** — builds gitignored `data/build/dpo-v2.jsonl` +
  `data/build/dpo-v2.report.json` from three first-party sources:
  1. healing approved-vs-rejected patches (`data/ml-review/healing-decisions.jsonl` → source `patches`);
  2. vault approve/reject pairs (`data/ml-review/vault-decisions.jsonl` → source `vault`);
  3. WP1 review-queue decisions on shadow-mode disagreements
     (`data/ml-review-queue.jsonl` → source `triples`; chosen = the approved
     output, rejected = the original candidate). A **rejected review row never
     becomes a pair** (structurally excluded at load).
  Producer decision records are grouped by input fingerprint; an input with
  only one decision kind is counted, never paired (a single outcome is not a
  preference signal).
- **Gates** (same family as `build_sft.py`/`dpo.py`): licence registry per
  source, first-party consent + tenantId, synthetic ban, `chosen == rejected`
  refused before *and after* PII stripping, golden-content refusal, golden
  host exclusion, deterministic 90/10 host split via
  `build_sft.assign_host_split`, PII stripping, counts report
  (`refusedByReason`, `byOrigin`, `bySplit`, `piiStripped`, output sha).
- **`ml/train/dpo.py`** — `--pairs` now defaults to the builder output; rows
  are gated by their **own** declared `metadata.source` (patches/vault/triples
  mixed files work); the 2000-pair client gate applies when client-derived
  rows are in scope.
- **Runbook** — new Step 1b with build + train commands and the DPO ship gate
  ("DPO beats SFT on golden, no gate regresses"). `npm run ml:dpo:build` added.
- **Tests** — `tests/python/test_ml_build_dpo.py` (9 passing): three-source
  load, reject-never-pairs, consent gate, golden-host refusal, chosen==rejected
  before/after PII, host split + report counts, `dpo.py` default path +
  per-row gating, missing producers report zero, missing pair file raises.
  Existing `test_ml_train.py` (58) unchanged and green.

Data reality: with no healing/vault producer exports and no approved review
rows yet, a builder run today writes 0 pairs and a truthful zero report. The
feedback loop fills as operators use the WP1 queue and the healing/vault
exports land.
## WP3 — Per-task measured readiness (`readyTasks`) (branch `ml/v2-wp3-readytasks`)

Built this run (decision D-036):

- **Registry** `data/models/model_registry.json` — every entry now carries
  `readyTasks: []` + a note; `ml/serve/registry.py` adds
  `effective_ready_tasks` / `assert_ready_tasks_provenance` (fail-closed: a
  non-empty scope without `ml.serve.register` provenance — writer, 64-hex
  report sha, measuredAt — is ignored, and `assert_servable` refuses such an
  entry outright).
- **Promotion** `ml/serve/register.py` — `--ready-task` (repeatable) +
  `--baseline-report` (×2). `TASK_SHIP_GATES` defines per-task thresholds
  (schema: jsonld_valid ≥95%; metadata: title_budget ≥90%; entity gap:
  grounding ≥80%; rag: explainer_citation 100%; invented_metrics = 0
  everywhere). A task is written into `readyTasks` only when all its gates
  pass **and** the candidate strictly beats both baselines on the same golden
  cases; a failing requested task refuses the entire promotion. The written
  provenance records the report sha, golden sha and baseline names.
- **Router** `ai/router.ts` — `isV1AdapterTask` now reads the measured scope
  via `getAdapterReadyTasks`/`isAdapterTaskReady`
  (`src/core/ai/custom-model.ts`, same fail-closed provenance rule in TS).
  `V1_ADAPTER_TASKS` stays only as a deprecated constant. **Tier 2 tasks can
  now graduate through exactly the same measured path** (no tier constraint).
  `src/core/claude.ts` uses the registry-based check; with today's registry
  (no ready entry) the adapter serves no task.
- **Shadow producer** `src/lib/review/shadow-recorder.ts` — in
  `AI_ADAPTER_MODE=shadow`, adapter-vs-standard disagreements are appended to
  the WP1 queue file `ml-review/shadow-disagreements.jsonl` (bounded at 5000
  rows, deduped, `consent: false` unless the v3 WP8 per-property flag is
  explicitly granted, so the DPO builder refuses them by default). Failures
  are swallowed — never breaks generation.
- **Tests** — `tests/python/test_ml_ready_tasks.py` (22): provenance variants,
  hand-edit refusal, gate thresholds, missing/tying baselines, promote
  end-to-end writes provenance, refused promotion leaves the registry
  untouched, CLI errors. `tests/adapter-ready-tasks.test.ts` (7): no-ready
  registry → no task; provenance variants; Tier 2 graduation; router wiring.
  Existing adapter-path tests updated to grant an explicit measured scope
  (mock), keeping the default fail-closed.

Data reality: `readyTasks` is empty everywhere; nothing was promoted. A real
GPU run + baseline evals are prerequisites for the first measured scope.
## WP8 — Extension inference guard (branch `ml/v2-wp8-extension-guard`)

Built this run (decision D-037):

- **Proxy client** `chrome-extension/src/engine/model-proxy.ts` — origin
  guard (https-only outside loopback dev, no userinfo, no private/link-local
  raw IPs), `resolveProxyOrigin` (derives the origin from the configured
  training API URL), `inferViaAppBackend` (operator bearer, 20s timeout,
  fail-soft `{ ok: false }` on every error path — never throws).
- **Client rewiring** `chrome-extension/src/engine/custom-model-client.ts` —
  `generateSeoAutoFix` (task `metadata_generation`), `generateGeoSummary`
  (task `rag_synthesis`) and `testCustomModelConnection` now go through the
  app backend. The direct-endpoint branches (Gemini `generativelanguage`
  URLs, custom REST URLs, `x-goog-api-key` / model bearer headers) are
  **removed**; `endpointId`/`apiKey` are legacy fields no longer used as a
  network target. Rules-engine fallback unchanged and always available.
- **Backend route** `src/app/api/extension/infer/route.ts` — operator-only
  (401 otherwise), task allowlist from the router tiers, prompt-size cap,
  `maxTokens` clamped; routes through `generateClaudeText` so the extension
  inherits `AI_ADAPTER_MODE`, output gates, canary bucketing and monitoring;
  503 `{ ok: false, reason: "inference unavailable" }` with no provider error
  text; never echoes the prompt.
- **Tests** — `tests/extension-model-proxy.test.ts` (11): guard accept/refuse
  matrix, origin resolution, payload shape + bearer, fail-soft paths,
  **no dial at all** when only a legacy direct endpoint is configured.
  `tests/extension-infer-route.test.ts` (6): 401s, task allowlist 400s,
  oversized/invalid input 400s, gated output, 503 without leaking provider
  secrets. `tests/custom-model-client.test.ts` rewritten to the proxy
  contract (15 passing) — assertions now pin that the ONLY network target is
  `/api/extension/infer` and the model key never appears in headers.
## WP9 — Weekly dataset refresh workflow (branch `ml/v2-wp9-weekly-refresh`)

Built this run:

- **Workflow** `.github/workflows/ml-weekly-dataset-refresh.yml` — weekly
  cron (Mondays 06:00 UTC) + `workflow_dispatch`. Least privilege: only
  `contents: read` + `pull-requests: write`. Steps: optional pull of raw
  sources from the private dataset repo (`ML_PRIVATE_DATASET_REPO`/`_TOKEN`
  secrets; skipped with a notice when unset), `ml.train.build_sft`,
  `ml.train.build_dpo`, `npm run train:validate`, then a **reports-only PR**
  (`ml/weekly-refresh/<date>`) carrying only the build reports (counts,
  sha256s, refusal reasons) — dataset rows stay in gitignored `data/build/`
  and on the private repo. The staging step strips any row-bearing keys
  (`rows`/`samples`/`cases`/`data`/`results`) belt-and-braces. The job never
  merges, never pushes to main, never promotes, never calls a live LLM.
- **Builder tweak** `ml/train/build_sft.py` — `--in` is now optional: a
  scheduled build with zero available sources writes a truthful zero-row
  report instead of failing (v1 behaviour unchanged when inputs are given;
  all 3 existing build_sft tests still pass).

Verified locally: zero-source SFT + DPO builds produce truthful zero reports,
report staging prints `0 rows kept/exported`, `train:validate` green, 472
pytest green. The PR itself can only be exercised on GitHub after merge.
## WP10 — Model card + proposal (branch `ml/v2-wp10-model-card`)

Built this run:

- **`docs/ml/MODEL_CARD.md`** — full card as a TEMPLATE: every measured field
  is `_unset_` (no GPU run, no ready adapter, no scores). Documents intended
  use, out-of-scope use, data (registry, host split, consent rules), eval
  table with the ship-gate thresholds, limitations, provenance, and
  instructions for the operator who fills it after the first run.
- **`docs/ml/PROPOSAL-commoncrawl-metadata.md`** (D-038) — investigation-only
  proposal for a Common Crawl metadata slice: what it would be, why it could
  help `metadata_generation`, the five open licence/governance questions
  (robots, copyright of metadata, PII, host overlap, recency), the minimal
  implementation path if accepted, and an explicit statement that
  `ml/sources.yaml` was NOT touched.
- **`docs/ml/PROGRESS.md`** — v2 phases 13–19 added to the table (PRs #79,
  #82, #84, #85, #86, stacked WP10; phases 19 marks WP4–WP7 not started).
- **`README.md`** — docs table now links PROGRESS, MODEL_CARD, DECISIONS,
  GPU_RUNBOOK and AGENT_LOG.

---

# SEO-Studio AI SEO Model (v2) — End of run

## WP4 — Tier 2 training slices (branch `ml/v2-wp4-tier2-slices`, follow-up pass)

WP4 was deferred at the v2 end (see below); it was built afterwards in a
follow-up pass, stacked on top of WP10. Everything in the earlier sections
about WP4 being "not started" applied only up to `ml/v2-wp10-model-card`.

- `ml/train/build_tier2.py` builds per-task Tier 2 slices
  (`data/build/tier2-<task>.jsonl` for the four Tier 2 jobs + a truthful
  `data/build/tier2.report.json`). Gates are the same family as
  `build_sft.py`: licence registry, per-job allowed sources, the synthetic
  ban (D-026), golden content/host refusal, PII stripping, content dedupe,
  deterministic host split (`build_sft.assign_host_split`).
- One new rule (D-039): a row must already carry a Tier 2 task tag
  (`task` or `metadata.category`); untagged rows are refused and counted.
  The builder never infers a task from prompt text.
- Data reality is unchanged and honest: with only unreviewed repo-synthetic
  rows available, the builder keeps 0 rows and the report says so
  (`repo_synthetic_unreviewed` counts). Nothing was fabricated to fill the
  slices.
- Tests: `tests/python/test_ml_build_tier2.py` — 16 tests (kept rows + meta,
  missing/non-Tier 2 tags, synthetic ban, unknown sources, first-party
  consent/tenant, duplicates, golden content + hosts, PII, zero-input
  truthfulness, `main()` outputs, per-job parametrization).
- Docs: D-039 appended to `docs/ml/DECISIONS.md`; the missing D-038 entry
  (WP10's Common Crawl proposal decision) was also recorded — WP10 created
  the proposal file but never appended the decision itself.

## WP5 — Page-type classifier training discipline (branch `ml/v2-wp5-classifier`, follow-up pass)

The v1 classifier (`ml/retrieve/classifier.py`: features, logistic
regression, macro-F1) already existed; what was missing was *training
discipline* — one file in, no split, so a train-set score could pass for a
real one. This WP adds that discipline without touching v1 behaviour:

- `ml/train/build_classifier.py` (D-040):
  - `build` — gates labelled `MlExample` rows (explicit source allowlist —
    `commoncrawl` excluded per D-038, `repo-synthetic` excluded per rule 6
    with no review exception), dedupes, strips PII from the input subtree,
    excludes golden hosts, and host-splits into
    `data/build/classifier-train.jsonl` / `classifier-eval.jsonl` +
    `classifier-split.report.json`.
  - `fit` — trains on the train split only, scores on the eval split only,
    and writes `classifier-fit.report.json` with macro-F1, per-class
    precision/recall/F1 and the confusion matrix. When a score cannot be
    computed honestly (eval split too small, one true label, train/eval
    overlap, no trainable rows) the report records `macroF1: null` with a
    reason — never an invented number. Weights go to gitignored
    `data/build/` only (rule 4; a test asserts the default path is
    gitignored).
- Tests: `tests/python/test_ml_build_classifier.py` — 22 tests (gating incl.
  D-038/rule-6 refusals, deterministic host split + leakage guard, dedupe,
  truthful zero states, score refusal reasons, CLI end-to-end, gitignored
  weights).
- Data reality is unchanged and honest: no labelled classifier source rows
  exist in the repo, so a build today keeps 0 rows and a fit reports
  `macroF1: null`. Nothing was fabricated.

## WP6 — Circuit breaker + monitoring hooks (branch `ml/v2-wp6-circuit-breaker`, follow-up pass)

WP6 was deferred at v2 end because a breaker "needs live traffic semantics
to test honestly". That was too pessimistic: the failure semantics are fully
deterministic and testable with an injected clock, so the breaker is built
with unit + integration tests instead of stubbed.

- `src/core/ai/circuit-breaker.ts` (D-041): per-task breaker over the
  adapter's serving paths. Failure = transport error or gate-failed output;
  5 consecutive failures trip a 60 s cooldown; half-open probe after the
  cooldown (one request); success closes, failure re-trips with doubled
  cooldown (cap 15 min); unresolved probes are abandoned after 30 s. The
  breaker can only ever *drop* — it cannot raise `AI_ADAPTER_MODE`, touch
  `shadow`/`off`, or widen measured scope (D-036 stays the only promotion
  path).
- `src/core/claude.ts` wiring: `tryAdapterForV1Task` records
  success/gate-fail/transport-error outcomes; on the serving paths
  (`canary`/`on`) a tripped task is dropped to the standard chain and
  counted (`<task>|breaker|dropped:<mode>`); `resetAdapterGateCounters`
  also resets the breaker; `getAdapterBreakerState()` is re-exported for
  monitoring surfaces.
- Tests: `tests/adapter-circuit-breaker.test.ts` — 12 tests (trip/reset,
  probe close/re-trip/cap/abandon, task isolation, monitoring snapshot,
  integration through `generateClaudeText` proving a tripped adapter is
  never called during cooldown).

## WP7 — Serving hardening (branch `ml/v2-wp7-serving-hardening`, follow-up pass)

WP7 was deferred at v2 end ("best done with the deployed topology in front
of us"). The deployed-independent parts are nonetheless well-defined and
testable, so they are built now; anything genuinely topology-dependent is
recorded as a documented reverse-condition in D-042 rather than guessed:

- `ml/serve/server.py` (D-042):
  - per-client token-bucket rate limiting on `/v1/chat/completions`
    (defaults 120 rpm / burst 30, `--rate-limit-rpm` / `--rate-limit-burst`,
    0 disables); over-limit → `429 rate_limited` + `Retry-After`;
    `/health` and `/v1/models` unlimited; client key = direct peer address
    (X-Forwarded-For deliberately untrusted);
  - constant-time bearer comparison (`hmac.compare_digest`);
  - v1 guarantees untouched: servability gate, fail-closed upstream,
    body-size cap, no prompt logging.
- `ml/serve/README.md`: hardening section + run flags.
- Tests: 7 new cases in `tests/python/test_ml_serve.py` (burst/refill/
  isolation/cap/disable, live-HTTP 429 + Retry-After, health unlimited,
  hmac source assertion) — the suite also brought `server.py` itself to
  clean ruff status (mechanical typing modernization only, no behaviour
  change).

## Status table

| WP | Title | Branch | PR | Status |
|---|---|---|---|---|
| WP1 | Human review queue | `ml/v2-wp1-review-queue` | [#79](https://github.com/nurunnobejisan/SEO-Studio/pull/79) | **built, merged into stack** |
| WP2 | DPO pair builder + feedback loop | `ml/v2-wp2-dpo-builder` | [#82](https://github.com/nurunnobejisan/SEO-Studio/pull/82) | **built** |
| WP3 | Per-task measured readiness (`readyTasks`) | `ml/v2-wp3-readytasks` | [#84](https://github.com/nurunnobejisan/SEO-Studio/pull/84) | **built** |
| WP4 | Tier 2 training slices | `ml/v2-wp4-tier2-slices` | stacked on WP10 | **built (follow-up pass)** |
| WP5 | Page-type classifier training | `ml/v2-wp5-classifier` | stacked on WP4 | **built (follow-up pass)** |
| WP6 | Monitoring + circuit breaker | `ml/v2-wp6-circuit-breaker` | stacked on WP5 | **built (follow-up pass)** |
| WP7 | Serving hardening | `ml/v2-wp7-serving-hardening` | stacked on WP6 | **built (follow-up pass)** |
| WP8 | Extension inference guard | `ml/v2-wp8-extension-guard` | [#85](https://github.com/nurunnobejisan/SEO-Studio/pull/85) | **built** |
| WP9 | Weekly dataset refresh workflow | `ml/v2-wp9-weekly-refresh` | [#86](https://github.com/nurunnobejisan/SEO-Studio/pull/86) | **built** |
| WP10 | Model card + CC proposal + docs | `ml/v2-wp10-model-card` | stacked on #86 | **built** |

Branches are stacked in merge order: #79 → #82 → #84 → #85 → #86 → WP10 →
WP4 (`ml/v2-wp4-tier2-slices`) → WP5 (`ml/v2-wp5-classifier`) →
WP6 (`ml/v2-wp6-circuit-breaker`) → WP7 (`ml/v2-wp7-serving-hardening`).
None was merged by the agent — merging is a human action.

## Check results (WP7 follow-up, on `ml/v2-wp7-serving-hardening`)

- `npm run typecheck` — clean
- `npm run lint` — no warnings/errors
- `npx vitest run` — **865 tests passed**
- `npm run test:ts` — green
- `npm run test:seo` — green
- `npm run train:validate` — golden v2 + sources + 17 dataset cards in sync
- `npm run ml:golden:check` — golden set matches frozen hash
- `python3 -m pytest tests/python -q` — **519 passed, 1 skipped** (+7 serving-hardening tests)
- `python3 -m ruff check ml/serve/server.py tests/python/test_ml_serve.py` — clean
- `npm run build` — production build succeeds
- Chrome extension `tsc` — clean

## Check results (WP6 follow-up, on `ml/v2-wp6-circuit-breaker`)

- `npm run typecheck` — clean
- `npm run lint` — no warnings/errors
- `npx vitest run` — **865 tests passed** (+12 breaker tests)
- `npm run test:ts` — green
- `npm run test:seo` — green
- `npm run train:validate` — golden v2 + sources + 17 dataset cards in sync
- `npm run ml:golden:check` — golden set matches frozen hash
- `python3 -m pytest tests/python -q` — **510 passed, 1 skipped**
- `npm run build` — production build succeeds
- Chrome extension `tsc` — clean

## Check results (WP5 follow-up, on `ml/v2-wp5-classifier`)

- `npm run typecheck` — clean
- `npm run lint` — no warnings/errors
- `npx vitest run` — **853 tests passed**
- `npm run test:ts` — green
- `npm run test:seo` — green
- `npm run train:validate` — golden v2 + sources + 17 dataset cards in sync
- `npm run ml:golden:check` — golden set matches frozen hash
- `python3 -m pytest tests/python -q` — **510 passed, 1 skipped** (+22 classifier discipline tests)
- `python3 -m ruff check ml/train/build_classifier.py tests/python/test_ml_build_classifier.py` — clean
- `npm run build` — production build succeeds
- Chrome extension `tsc` — clean

## Check results (WP4 follow-up, on `ml/v2-wp4-tier2-slices`)

- `npm run typecheck` — clean
- `npm run lint` — no warnings/errors
- `npx vitest run` — **853 tests passed**
- `npm run test:ts` — green
- `npm run test:seo` — green
- `npm run train:validate` — golden v2 + sources + 17 dataset cards in sync
- `npm run ml:golden:check` — golden set matches frozen hash
- `python3 -m pytest tests/python -q` — **488 passed, 1 skipped** (+16 Tier 2 builder tests)
- `python3 -m ruff check ml/train/build_tier2.py tests/python/test_ml_build_tier2.py` — clean
- `npm run build` — production build succeeds
- Chrome extension `tsc` — clean

## Check results (final, on `ml/v2-wp10-model-card`)

- `npm run typecheck` — clean
- `npm run lint` — no warnings/errors
- `npx vitest run` — 109 files, **853 tests passed**
- `npm run test:ts` — green
- `npm run test:seo` — green
- `npm run train:validate` — golden v2 + sources + 17 dataset cards in sync
- `npm run ml:golden:check` — golden set matches frozen hash
- `python3 -m pytest tests/python -q` — **472 passed, 1 skipped**
- `ruff check` on newly written/edited Python files — clean (pre-existing v1
  files carry older-style lint debt and were left untouched)
- `npm run build` — production build succeeds
- Chrome extension `tsc` — clean

## What is honest about the data

- **No adapter is trained, promoted or deployed.** Registry `readyTasks` is
  empty; both v1 registry entries remain retired/unverified; `AI_ADAPTER_MODE`
  defaults to `off`. No score anywhere is fabricated.
- The DPO/SFT builders run today write **zero rows and truthful zero
  reports** — the feedback sources (healing/vault exports, approved review
  rows) do not exist yet.
- Golden v2 candidates remain `humanReviewed: false`; no review row was
  approved by the agent (hard limit).

## Why WP7's topology-dependent scope was not guessed

WP4–WP6 were deferred at v2 end but subsequently built in the follow-up
pass — see their sections above. WP7's deployment-independent parts are
built too (see its section above). What remains open:

- **WP7 (topology-dependent hardening):** proxy-aware client keys, TLS
  termination, and network placement are decisions about a deployment that
  does not exist yet; D-042 records the exact condition under which each can
  be revisited instead of hard-coding guesses.

## v2 follow-up pass complete — all ten packages built

All of WP1–WP10 are now built. The only remaining deferred scope is
live-traffic dashboarding (WP6 state is exposed for whoever builds the
ops surface), the topology-dependent serving decisions recorded in D-042,
and the actual GPU run itself (human-only). See the status table for the
full branch chain.

## Defaults the agent took

- D-035 pair semantics (paired human decisions, input fingerprint).
- D-036 `readyTasks` fail-closed provenance (writer + 64-hex sha + measuredAt)
  enforced in both Python and TS.
- D-037 extension proxies all tuned inference through the app backend.
- D-038 Common Crawl metadata slice recorded as proposal only.
- Weekly cron scheduled Mondays 06:00 UTC; reports-only PRs.

## What the human should do next

1. Merge the stacked PRs in order (#79 → #82 → #84 → #85 → #86 → WP10).
2. Review/act on the golden v2 candidates in the review queue
   (`/settings/ai-training/review`) — approvals are human-only.
3. Pull raw sources into the private dataset repo and run the GPU job per
   `docs/ml/GPU_RUNBOOK.md` (baselines → SFT → DPO → eval → register).
4. First promotion: `ml.serve.register --ready-task <task> --baseline-report …`
   — only a human runs it; the PRs' tooling refuses hand-edited scope.
5. Answer the five licence questions in
   `docs/ml/PROPOSAL-commoncrawl-metadata.md` before considering registry
   changes.
6. Set `ML_PRIVATE_DATASET_REPO` / `ML_PRIVATE_DATASET_TOKEN` secrets if the
   weekly workflow should pull raw sources; without them it still opens
   truthful zero reports.

## Out-of-scope problems noticed (not fixed here)

- Multiple agent sessions commit to the same working checkout; concurrent
  work should use dedicated worktrees.
- Pre-existing ruff lint debt in v1 Python modules (`build_sft.py`,
  `dpo.py`, `register.py`) — new files were kept clean but old ones were not
  "fixed" to avoid churn.
- `CustomModelConfig.endpointId/apiKey` remain in extension storage as legacy
  fields; a v3 cleanup could remove them from the settings UI entirely.
