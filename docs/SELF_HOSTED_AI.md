# 100% self-hosted AI for SEO & GEO Studio

This document describes the **shipped 3.2.0 contract**: how the app runs with no
AI configuration, how to connect an OpenAI-compatible model you own, and which
data and credentials stay operator-only. It is written against the code in this
checkout; commands are labelled so you can tell what exists in the repo from
what you must supply or verify yourself.

Legend:

- **[REPO]** — command, flag, file or env var that exists in this checkout.
- **[UPSTREAM TOOL]** — real command from an upstream project's own documentation
  (PEFT / llama.cpp / vLLM / Caddy). Not a script in this repo. Verify against the
  version you install.
- **[OPERATOR]** — capability this repo does not provide; you must supply the
  file, script, credentials or configuration. No flags are invented here.

## 1. Contract at a glance

1. **Provider order is `custom-model -> deterministic`.** **[REPO]**
   `src/core/ai/models.ts` lists only those two providers. There is no hosted
   LLM fallback chain: every failure returns grounded deterministic text tagged
   `source: "deterministic"` (`src/core/ai/custom-model.ts`, `src/core/claude.ts`).
2. **`AI_MODE` is live.** **[REPO]** `self` is the default (unset or any value
   other than the literal `deterministic`); `AI_MODE=deterministic` disables the
   model call entirely, even when an endpoint is configured. Hosted LLM names
   (Anthropic, Gemini, Groq, OpenRouter, Pollinations, OpenAI, Perplexity) are
   not request paths; setting their legacy env vars does not enable them. The
   visibility adapters likewise report `configured: false` and `unavailable`
   without making a network call.
3. **Zero-env operation is a first-class mode.** With no endpoint and no keys,
   the rules engine, deterministic drafting, hashing embeddings, audits and
   imports work. You do not need an API key to start.
4. **Vercel is not self-hosted infrastructure.** This guide makes *model calls*
   self-hosted. To own the whole stack, run the app with `npm run build &&
   npm run start` **[REPO]** on your own host; the model-host side is unchanged.
5. **No trained model is checkpointed here.** **[REPO]**
   `data/models/model_registry.json` has `activeModelId: null` and two
   `status: "retired"` Gemini 1.5 Flash entries. `ml/serve/server.py` refuses
   anything that is not `ready`; with no upstream it answers
   `503 upstream_not_configured` and never fabricates a completion. A `ready`
   entry must be earned by `python3 -m ml.serve.register`.
6. **The embedding service and compose file now exist.** **[REPO]**
   `ml/serve/embed_server.py` (stdlib `/health` and `/embed`) and
   `docker-compose.yml` are checked in. See §5 and §6.
7. **Data provenance is explicit.** **[REPO]** Reports and UI badges use
   `measured | estimated | imported | unavailable`
   (`src/components/data/ProvenanceBadge.tsx`). Keyword rows additionally tag
   `imported`, `discovered` or `demo`; trained/sample matrices are quarantined
   under a synthetic `demo-property` identity and are never presented as
   measured data for an active property (`src/lib/keywords/demo.ts`).

## 2. Zero-env mode (the default)

```bash
npm install
npm run dev                 # [REPO] Next.js on http://localhost:3000
```

No `.env.local` is required. With `CUSTOM_MODEL_ENDPOINT` unset,
`isCustomModelConfigured()` is false and `runOwnModelTask()` returns
deterministic output for every task. Useful checks:

- **Settings → AI** shows `AI_MODE` (`self` by default), the resolved model id,
  adapter mode, health and latency, and a **Test model** button. **[REPO]**
  `src/components/pages/AiSettingsClient.tsx`.
- **`GET /api/ai/status`** **[REPO]** returns mode, adapter mode, model, endpoint
  host, `configured`, the last health probe, latency, status label and source
  badge. It returns no key. Safe with no env configuration.
- **`POST /api/ai/test`** **[REPO]** sends one fixed prompt through the same
  own-model → deterministic chain and reports the true `source`, badge and
  latency. It is public only while it cannot reach a model (zero env or
  `AI_MODE=deterministic`); as soon as `CUSTOM_MODEL_ENDPOINT` is configured in
  self mode it requires an operator bearer/session, with the same stable 401
  sign-in shape as other operator writes.

To pin this mode explicitly, set `AI_MODE=deterministic`; then no network call is
made even if an endpoint is present. To verify locally without a configured
endpoint:

```bash
curl -sS http://localhost:3000/api/ai/status
curl -sS -X POST http://localhost:3000/api/ai/test
```

The second call is intentionally public in zero-env mode: it is a fixed prompt,
sends no user data, and returns deterministic text. With an own endpoint
configured, add `-H "Authorization: Bearer $SEO_STUDIO_API_BEARER_TOKEN"` (or a
signed `cw_session` cookie) because the same route can then reach your model.

## 3. Own-model mode

All model settings are read from server env only — never from a request body.
Set them in `.env.local` or your deployment's environment:

```env
AI_MODE=self
CUSTOM_MODEL_ENDPOINT=https://models.example.com/v1/chat/completions
CUSTOM_MODEL_ID=seo-studio-<runId>
CUSTOM_MODEL_API_KEY=<same value as SERVE_API_KEY on the gateway>

# Optional rollout control; unset = on when an endpoint is configured.
AI_ADAPTER_MODE=on
AI_ADAPTER_CANARY_PCT=0
```

Rules enforced in code **[REPO]**:

- The endpoint must be `http:` or `https:`, carry no credentials, resolve only
  to public addresses, and pass the SSRF guard at call time. An exact loopback
  URL is accepted only when it equals `CUSTOM_MODEL_ENDPOINT` **and**
  `NODE_ENV` is not `production`. Use a TLS hostname in production; do not point
  the app at `127.0.0.1:8080` there.
- `GET /health` is derived from the completions URL (the `/v1/chat/completions`
  and `/v1` suffixes are stripped before `/health` is appended) and **cached for
  60 seconds**. The green gate requires HTTP 200 with `{ "ok": true }` and no
  explicit `upstreamConfigured: false`; the health snapshot also reports whether
  `CUSTOM_MODEL_ID` appears under `servableModels`. The gateway itself refuses a
  non-`ready` id, which the client surfaces as a deterministic fallback.
- Completions use a **20-second timeout and one retry** on network/5xx failures;
  4xx failures break immediately. `CUSTOM_MODEL_API_KEY` is sent as
  `Authorization: Bearer …`.
- JSON tasks (`schema_generation`, `metadata_generation`) request
  `response_format: { type: "json_object" }` and are checked with zod plus
  `src/core/ai/output-gates.ts`. Invalid JSON, a failed gate, a red health
  probe, an unsafe endpoint or a transport error all fall back to deterministic
  text with `source: "deterministic"`. **There is no hosted fallback.**
- `CUSTOM_MODEL_ID` defaults to `seo-studio-unified`. The local selector rejects
  retired ids and `gemini-1.5-flash*`; the gateway additionally requires a
  `ready` registry entry. With no promoted model, expect `404`/`403` from the
  gateway — not a silent substitute.
- `AI_ADAPTER_MODE` is `off | shadow | canary | on`. Unset means `on` when an
  endpoint is configured and `off` otherwise; invalid values fail closed to
  `off`; `AI_MODE=deterministic` always forces `off`. `shadow` evaluates the own
  model but serves deterministic text, `canary` uses a deterministic FNV-1a
  bucket of `propertyId || requestId` against `AI_ADAPTER_CANARY_PCT`, and `on`
  serves validated own-model output.

Observability counters and latency are recorded per task/mode
(`recordGateCounters`, `recordLatencyMetric` in `src/core/claude.ts`), including
shadow and canary routing decisions.

## 4. Gateway, model hosting and promotion

### 4.1 The checked-in gateway — **[REPO]**

`ml/serve/server.py` is stdlib-only and speaks `/health`, `/v1/models` and
`POST /v1/chat/completions`. From the repository root (so the default registry
path resolves):

```bash
python3 -m ml.serve.server --host 127.0.0.1 --port 8000 \
  --upstream https://inference.example.com/v1
SERVE_API_KEY=... python3 -m ml.serve.server --upstream ... --api-key ...
python3 -m ml.serve.server --adapter /path/to/adapter
```

Real flags: `--host`, `--port`, `--registry`, `--upstream`, `--adapter`,
`--allow-unverified`, `--api-key`. Real env: `SERVE_UPSTREAM`, `SERVE_API_KEY`,
`UPSTREAM_API_KEY`. `--upstream` is the **base URL only** (the gateway appends
`/chat/completions`); `UPSTREAM_API_KEY` is forwarded to the inference server.
`--allow-unverified` is a smoke-test flag only. No prompt text is logged.

Promotion is earned, never typed **[REPO]**:

```bash
python3 -m ml.serve.register --manifest <manifest>.json --report <report>.json --dry-run
python3 -m ml.serve.register --manifest <manifest>.json --report <report>.json --active
```

Other real flags: `--registry`, `--golden`, `--model-id`, `--allow-failures`,
`--force`. The eleven gates require a real train run, allow-listed base model
and licence, golden/report hash agreement and complete outputs coverage; writes
are atomic with a `.bak`. See `ml/serve/README.md` and `docs/ml/GPU_RUNBOOK.md`.

### 4.2 Inference server — **[UPSTREAM TOOL]**

The supported production path is an OpenAI-compatible server in front of the
LoRA adapter. Real upstream examples (verify against installed versions):

```bash
# llama.cpp with a GGUF Q4_K_M (no merge needed after conversion)
./build/bin/llama-server -m /srv/seo-studio/gguf/<runId>-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8080 -a seo-studio-<runId> -c 4096

# vLLM with the PEFT adapter directly
vllm serve Qwen/Qwen3-1.7B --enable-lora \
  --lora-modules seo-studio-<runId>=/srv/seo-studio/adapters/<runId> \
  --host 127.0.0.1 --port 8001
```

Keep those ports on loopback. Training/eval commands that **are** in the repo
include `npm run train:validate`, `npm run ml:golden:check`,
`python3 -m ml.train.build_sft …`, `python3 -m ml.train.sft … --train`,
`python3 -m ml.train.evaluate --endpoint …` and `python3 ml/eval/run_eval.py …`;
see `docs/ml/GPU_RUNBOOK.md` for the full sequence.

### 4.3 Assets you must supply — **[OPERATOR] / [UPSTREAM TOOL]**

There is no repo script to merge a PEFT adapter, convert to GGUF, quantize to
Q4_K_M, or manage private weight storage. Use PEFT `merge_and_unload()` and
llama.cpp `convert_hf_to_gguf.py` / `llama-quantize` upstream, or serve the LoRA
with vLLM. Keep weights and client data out of git. Supply the TLS reverse
proxy, DNS, firewall and secret management for `SERVE_API_KEY` /
`CUSTOM_MODEL_API_KEY`; a minimal Caddyfile **[OPERATOR]** is:

```caddyfile
models.example.com {
    reverse_proxy 127.0.0.1:8000
}
```

## 5. Embeddings: deterministic default and `embed_server.py`

**Default — [REPO]:** `createEmbedderFromEnv()` in `ai/rag/embedder.ts` uses an
offline FNV-1a hashing embedder (unigrams + bigrams, L2-normalised, 256
dimensions) when `EMBEDDINGS_ENDPOINT` is unset. It is stable across processes
and needs no network or key.

**Optional own service — [REPO]:** `ml/serve/embed_server.py` is a stdlib
`ThreadingHTTPServer` with exactly two route families:

| Route | Contract |
|---|---|
| `GET /health` (also `/v1/health`) | `{"ok":true,"model":…,"dimensions":…,"endpoints":["/health","/embed"]}` |
| `POST /embed` (also `/v1/embed`) | Body `{"input":[text,…]}`, capped at 8 MB / 256 inputs / 20,000 chars per input; returns `{"data":[{"embedding":[float,…]},…],"model":…,"dimensions":…}` |

It defaults to `hashing-blake2b` (dimensions `EMBED_DIMENSIONS`, default 256),
never downloads at request time, and optionally loads a **local**
`sentence-transformers` model via `EMBED_MODEL`. Bind with `EMBED_BIND`
(default `127.0.0.1`) and `EMBED_PORT` (default `8010`). `SERVE_API_KEY`, when
set, requires `Authorization: Bearer …` on `/embed`.

```bash
EMBED_DIMENSIONS=256 python3 -m ml.serve.embed_server       # [REPO]
curl -sS http://127.0.0.1:8010/health
curl -sS http://127.0.0.1:8010/embed -H 'content-type: application/json' \
  -d '{"input":["Example Hotel, Denver"]}'
```

Set `EMBEDDINGS_ENDPOINT` to your own `/embed` URL. Hosted embedding APIs are
rejected by `isOwnEmbeddingsEndpoint()`. There is deliberately **no** silent
fallback to hashing once an endpoint is set (D-018): a failure surfaces as an
error rather than mixing vector spaces. The env-driven embedder does **not**
read an embedding API key, so keep `/embed` on a trusted network or add proxy
auth; a direct `createHttpEmbedder(endpoint, { apiKey })` caller can supply a
bearer itself.

## 6. Docker Compose — [REPO]

`docker-compose.yml` is checked in and declares three services:

| Service | Image / profile | Host port | Role |
|---|---|---|---|
| `gateway` | `python:3.11-slim` (always) | `8000:8000` | `python3 -m ml.serve.server`, registry `/app/data/models/model_registry.json` |
| `embeddings` | `python:3.11-slim` (always) | `8010:8010` | `python3 -m ml.serve.embed_server` |
| `inference` | `ghcr.io/ggml-org/llama.cpp:server`, profile `local-model` | internal `8080` | llama.cpp server; expose only via the gateway |

```bash
docker compose up -d                        # [REPO] gateway + embeddings
docker compose --profile local-model up -d # [REPO] adds inference on 8080
docker compose down                         # [REPO]
```

Compose variables: `MODEL_DIR` (default `./models`), `LLAMA_MODEL_FILE`
(default `model.gguf`), `LLAMA_CTX_SIZE` (default `4096`), `SERVE_UPSTREAM`
(default `http://inference:8080/v1`), `SERVE_API_KEY`, `UPSTREAM_API_KEY`,
`EMBED_DIMENSIONS` (default `256`) and `EMBED_MODEL`. The compose comments give
development-only app values:

```env
CUSTOM_MODEL_ENDPOINT=http://localhost:8000/v1/chat/completions
EMBEDDINGS_ENDPOINT=http://localhost:8010/embed
CUSTOM_MODEL_ID=seo-studio-unified
```

For a production deployment, terminate TLS in front of the gateway and point
the app at that public hostname; the app's SSRF rules do not weaken in
production. Note that the compose `embeddings` service forwards
`SERVE_API_KEY`: if you set it to a non-empty value, `/embed` will return 401
for the app's env-driven embedder (which sends no bearer). Leave it empty on a
trusted network or put auth in the proxy.

## 7. Egress allowlist and SSRF protections — [REPO]

`src/lib/security/egress.ts` enforces the outbound rules:

- `configuredEgressHosts()` allows only the hosts of `CUSTOM_MODEL_ENDPOINT`
  and `EMBEDDINGS_ENDPOINT`. Everything else must be an audited crawl target
  registered by `assertEgressAllowed()` or an explicit per-call `allowedHosts`.
- `assertOutboundHostAllowed()` runs **before** any fetch; the shared
  `src/lib/security/host-policy.ts` denies hosted LLM/SEO API hosts (including
  all of `googleapis.com` and hosted-provider subdomains) and URLs with embedded
  credentials, even when supplied via env, an injected test transport or a
  redirect. Blocked requests raise `EgressBlockedError`.
- DNS is resolved and any private, loopback, link-local or reserved address is
  rejected. Redirects are followed manually and every hop is re-validated
  (limit 5); model and embedding calls use `maxRedirects: 0`. Bodies are capped
  by `readTextCapped()`.
- The dev-only exact-loopback bypass requires `NODE_ENV !== "production"` and
  is never available to arbitrary request-supplied URLs.

Model and embedding settings are env-only, so a client cannot steer the app to
another host. For a hard global rate limit on public routes, supply a shared
store **[OPERATOR]**; the built-in limiter is per server instance.

## 8. External SEO/GEO data is user-uploaded only

A local model cannot measure search volume, KD, live ranks, backlinks, AI
citations or GSC clicks. Bring those in as `imported` inputs and mark anything
without a source `unavailable`; never let generated copy invent them
(`ALLOW_SIMULATED_DATA=0`, output gates and eval fabricated-metric checks).

| Source | Real self-hosted path — [REPO] |
|---|---|
| Keyword exports | `POST /api/ingest` (`multipart/form-data`, `files[]` up to 50, `property` JSON, optional `rules` JSON). `src/lib/engine/parse.ts` reads `.csv/.tsv/.txt/.xlsx/.xls/.json`. The Setup UI's keyword dialog stores validated rows per property (identity = name + URL); rows are tagged `imported` with line-level rejections. |
| Keyword discovery | `POST /api/keywords/discover` crawls the same host, bounded pages/bytes/redirects with `safeFetch`, then applies deterministic TF-IDF/n-gram extraction. It reports `metricsUnavailable: true` — no volume or KD is measured. Candidates are `discovered`, not imported measurements. |
| Semrush export | `POST /api/semrush-pull` with `{ property, rules, csv }` parses operator-supplied CSV/TSV text locally. Without `csv` it returns `503`; no hosted Semrush API is called and `SEMRUSH_API_KEY` is never read. |
| VisibilitySuite | `POST /api/visibility-suite` with `action: "export_payload"` builds a portable JSON batch offline; `action: "import_report"` with `rawReport` echoes an `imported` object (score / citations / engineBreakdown) without inventing a missing score; `action: "sync_api"` is disabled (`503`). |
| AI visibility / citations | `POST /api/visibility` with `{ targetUrl, brand?, mode?, csv }` imports citation rows (header: `prompt,provider,available,mentioned,ownCitations,citations,answerDate`) into a `csv_…` run. Without `csv`, the tracker generates buyer prompts but records every hosted provider as `unavailable`. |
| Google Drive | `POST /api/drive-sync` reads CSV/XLSX from a property folder's `01-semrush/` subfolder and needs **operator-only** `GOOGLE_SERVICE_ACCOUNT_B64` plus the explicit `ALLOW_GOOGLE_WORKSPACE_INTEGRATIONS=true` opt-in. Credentials alone leave the path disabled; it is not part of the self-hosted default. |
| Search Console | `/api/outcomes` reads measured clicks/impressions/position through operator credentials **and** `ALLOW_GOOGLE_WORKSPACE_INTEGRATIONS=true`; you can also import a GSC CSV for offline analysis with no credential or flag. Do **not** remap GSC clicks into the keyword `volume` column of `/api/ingest` — that parser treats `clicks` as a volume alias. |

Sample/trained keyword matrices are labelled `demo` and live under a synthetic
`demo-property`; they are never written into an active property's bucket.
Reports export only values present in the audit, with `Not available` for
missing dimensions (`docs/REPORTING.md`).

## 9. Public audit mode

**[REPO]** `PUBLIC_AUDIT_MODE=on` is the default (only `off`, `false` or `0`
disable it). It exposes exactly two deterministic endpoints without an
operator session:

- `GET|POST /api/full-audit`
- `POST /api/tasks/site-crawl/run`

Middleware strips any client-supplied public marker and sets it itself, so a
caller cannot claim public status on protected routes. Anonymous calls are
capped at **5 audits / 10 minutes per IP** (in-memory per instance; an abuse
brake, not a billing quota). Public audits force `includeGsc: false` and
`allowSimulated: false`, cap `maxPages` at **25** (`GET /api/full-audit` uses
10), and never call a model. CMS writes, model-backed rewriting, platform APIs,
Drive sync and operator data routes remain authenticated.

```bash
curl -sS -X POST http://localhost:3000/api/full-audit \
  -H 'content-type: application/json' \
  -d '{"targetUrl":"https://example.com","maxPages":25}'
```

Set `PUBLIC_AUDIT_MODE=off` to require operator auth for every API route.

## 10. How to turn it on

1. **Zero-env:** `npm install && npm run dev`. No keys, no endpoint. Open
   **Settings → AI** and call `/api/ai/status`; optionally pin
   `AI_MODE=deterministic`.
2. **Own model:** train/evaluate a real run and promote it with
   `python3 -m ml.serve.register … --active`; start an OpenAI-compatible
   upstream and the repo gateway (§4), put TLS in front of it, then set
   `AI_MODE=self`, `CUSTOM_MODEL_ENDPOINT`, `CUSTOM_MODEL_ID` and
   `CUSTOM_MODEL_API_KEY` (§3). Verify the gateway's `/health` shows
   `upstreamConfigured: true` and your id under `servableModels`.
3. **Roll out:** begin with `AI_ADAPTER_MODE=shadow`, review latency/gate
   counters, move to `canary` with `AI_ADAPTER_CANARY_PCT`, then `on`. Roll back
   instantly with `AI_ADAPTER_MODE=off`, `AI_MODE=deterministic`, or by unsetting
   `CUSTOM_MODEL_ENDPOINT`.
4. **Embeddings:** leave `EMBEDDINGS_ENDPOINT` unset for the deterministic
   embedder, or start `python3 -m ml.serve.embed_server` / use the compose
   `embeddings` service and set `EMBEDDINGS_ENDPOINT` to that `/embed` URL.
   Check `/health` before switching.
5. **External data:** upload CSV/XLSX/JSON through the Setup UI or the routes
   in §8. Keep Google/GSC credentials optional and operator-only; they are inert
   unless you also set `ALLOW_GOOGLE_WORKSPACE_INTEGRATIONS=true`. Hosted SEO
   pulls are disabled.
6. **Public audits:** leave `PUBLIC_AUDIT_MODE=on` for the capped anonymous
   deterministic audit surface, or set it to `off` for a private deployment.

## 11. Command index

**[REPO] — app and data**

```bash
npm install
npm run dev
npm run build && npm run start
npm run train:validate
npm run ml:golden:check
npm run brain:export-lora
npm run gsc:mcp
python3 -m ml.train.build_sft --in <file>=<source> --out data/build/sft-v2.jsonl --report data/build/sft-v2.report.json
python3 -m ml.train.sft --data data/build/sft-v2.jsonl --config <config>.json --train
python3 -m ml.train.evaluate --endpoint <url> --out <outputs>.jsonl
python3 ml/eval/run_eval.py --outputs <outputs>.jsonl --out <report>.json
python3 -m ml.serve.server --host 127.0.0.1 --port 8000 --upstream <base-url>/v1
python3 -m ml.serve.register --manifest <manifest>.json --report <report>.json --dry-run
python3 -m ml.serve.register --manifest <manifest>.json --report <report>.json --active
python3 -m ml.serve.embed_server
docker compose up -d
docker compose --profile local-model up -d
```

**[UPSTREAM TOOL] / [OPERATOR] — not repo scripts**

```bash
# PEFT merge (merge_and_unload in your own script), llama.cpp conversion/quantize,
# llama-server / vLLM flags in §4.2, and Caddy TLS in §4.3.
```

## 12. Remaining operator responsibilities

1. Train and promote a genuine `ready` adapter; none is checked in.
2. Supply the merge script, GGUF conversion/quantization build and private
   weight storage.
3. Supply the TLS reverse proxy, DNS, firewall, secret management and (if
   needed) a shared rate-limit store.
4. Supply your own measured keyword/ranking/backlink/citation/GSC exports; the
   model must never invent them.

## 13. Offline Typed SEO Model (`seo-studio:9b` + Deterministic Fallback)

For zero-cost local/offline execution without hosted APIs, the repo ships a
strictly-typed inference layer across Python and TypeScript:

1. **Ollama Modelfile — [REPO] + [UPSTREAM TOOL]:** Build the local model from an
   installed base checkpoint (`qwen3.5:9b`) and serve it via loopback Ollama:
   ```bash
   ollama create seo-studio:9b -f ml/serve/Modelfile.seo-studio
   ```
2. **Python Strictly-Typed SDK & CLI — [REPO]:**
   [`ml/offline_model.py`](../ml/offline_model.py) validates every input and
   output with Pydantic v2 (`extra="forbid"`), constrains Ollama `/api/chat`
   via `format=<Schema>.model_json_schema()`, enforces `schemas/known-schema-types.json`,
   and falls back offline (`--mode deterministic`) when Ollama is stopped:
   ```bash
   python3 -m ml.offline_model info
   python3 -m ml.offline_model run --task full --url https://example.com/hotel --brand "Example" --city "Dhaka"
   python3 -m ml.offline_model run --task metadata_generation_bn --language bn --mode deterministic --url https://example.com/bn --title "হোটেল তথ্য"
   ```
3. **TypeScript SDK, CLI & API Route — [REPO]:**
   [`src/core/ai/offline-seo-model.ts`](../src/core/ai/offline-seo-model.ts)
   and [`src/app/api/ai/offline-seo/route.ts`](../src/app/api/ai/offline-seo/route.ts)
   mirror all six SEO tasks plus `full` bundles with Zod runtime contracts,
   `runOwnModelTask` (`custom-model -> deterministic`), `gateOutput`, and operator auth:
   ```bash
   npm run seo:model -- --url https://example.com --title "Example Page" --mode deterministic
   ```
   To route Next.js own-model calls through local Ollama's OpenAI-compatible
   endpoint via the checked-in gateway during local development (`NODE_ENV !== "production"`):
   ```bash
   SERVE_UPSTREAM=http://127.0.0.1:11434/v1 python3 -m ml.serve.server --allow-unverified
   ```
   (Remember `ml/serve/register` and `data/models/model_registry.json` remain
   strictly reserved for evaluated LoRA adapters; local `seo-studio:9b` does not
   modify the adapter registry.)
