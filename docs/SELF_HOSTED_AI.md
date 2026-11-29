# 100% self-hosted AI for SEO & GEO Studio

This document describes how to run the **AI/ML inference** of SEO & GEO Studio on infrastructure you own, with the Next.js app deployed on Vercel as requested. It is written against the code in this repository; commands are labelled so you can tell what is a real repo command and what you must supply yourself.

Legend:

- **[REPO]** — command, flag, file or env var that exists in this checkout.
- **[UPSTREAM TOOL]** — real command from the upstream project's own documentation (PEFT / llama.cpp / vLLM / Caddy). Not a script in this repo. Verify against the version you install.
- **[OPERATOR]** — capability this repo does not provide; you must supply the file, script or configuration. No flags are invented here.

## 1. Scope and honest limits

1. **Vercel is not self-hosted infrastructure.** This guide makes the *model calls* self-hosted. If you need the entire stack on your own hardware, deploy the Next.js app with `npm run build && npm run start` on your own host instead of Vercel; the model host side is unchanged. **[REPO]** scripts: `build`, `start` in `package.json`.
2. **There is no trained model in this repo.** `data/models/model_registry.json` currently contains only two `status: "retired"` Gemini 1.5 Flash entries and `activeModelId: null`. `ml/serve/server.py` refuses to serve anything that is not `ready`; with no upstream it answers `503 upstream_not_configured` and never fabricates a completion. You must train, evaluate and promote a real QLoRA run before the app can use a tuned model.
3. **`AI_MODE=self` is not read by this code.** **[REPO]** `src/core/ai/adapter-mode.ts` reads `AI_ADAPTER_MODE` (`off | shadow | canary | on`, default `off`) and `AI_ADAPTER_CANARY_PCT`. You may set `AI_MODE=self` as an operator marker, but it does not enable anything. The effective settings are listed in §4.
4. **There is no `ml/serve/embed_server.py` in this checkout.** It is mentioned in `ml/README.md` and `.env.example`, but neither the file nor any git history for it exists here. Optional self-hosted embeddings are covered in §7 and §9 using a real, supported path instead.
5. **No adapter-export / merge / GGUF-convert / quantize script exists in `ml/`.** **[REPO]** training writes a PEFT adapter directory; `docs/ml/GPU_RUNBOOK.md` gives the real command to upload it to a private Hugging Face repo. Everything after that is **[UPSTREAM TOOL]** / **[OPERATOR]** work.

## 2. Architecture

```
Next.js on Vercel
   │  HTTPS, public hostname (SSRF guard refuses loopback/private hosts)
   ▼
Caddy / nginx on owner's VPS   ← TLS termination (owner's domain + cert)
   │  127.0.0.1:8000
   ▼
python3 -m ml.serve.server      ← SERVE_API_KEY bearer, registry servability gate
   │  --upstream http://127.0.0.1:8080/v1
   ▼
llama.cpp llama-server (GGUF Q4_K_M)  ──or──  vLLM + LoRA
   127.0.0.1:8080 (never exposed to the internet)

Optional: separate HTTPS embedding endpoint (EMBEDDINGS_ENDPOINT) or no endpoint →
deterministic offline hashing embedder.
```

The gateway loads `data/models/model_registry.json` **[REPO]** relative to its working directory, so start it from the repository root (or pass `--registry`). A `CUSTOM_MODEL_ID` that is not a `ready` entry in that file gets `404` / `403` from the gateway even if the upstream model answers.

## 3. What this repo really provides

| Concern | Reality in this checkout |
|---|---|
| OpenAI-compatible gateway | **[REPO]** `ml/serve/server.py`: `/health`, `/v1/models`, `/v1/chat/completions`; `--host`, `--port`, `--registry`, `--upstream`, `--adapter`, `--allow-unverified`, `--api-key`; env `SERVE_UPSTREAM`, `SERVE_API_KEY`, `UPSTREAM_API_KEY`. Stdlib only. |
| Gateway auth | **[REPO]** `SERVE_API_KEY` / `--api-key` requires `Authorization: Bearer <key>` on all routes; the app sends `CUSTOM_MODEL_API_KEY`. |
| Model provenance gate | **[REPO]** only `status: ready` entries; `unverified` needs `--allow-unverified` (smoke tests only); `retired` is refused. Promotion is earned via `python3 -m ml.serve.register` (11 gates), never typed by hand. |
| Training → adapter | **[REPO]** `ml/train/sft.py`, `ml/train/dpo.py`; adapter saved at `ml/train/outputs/<runId>/adapter/`. |
| Dataset export | **[REPO]** `npm run brain:export-lora` → `scripts/export-lora-dataset.ts`; `python3 -m ml.train.dataset`; `python3 -m ml.train.build_sft`. |
| Adapter upload off-box | **[REPO]** `huggingface-cli upload "$ML_PRIVATE_DATASET_REPO" ... --repo-type dataset --private` in `docs/ml/GPU_RUNBOOK.md`. |
| Merge LoRA into base weights | **[OPERATOR]** no repo script. PEFT `merge_and_unload()` upstream API below. |
| HF → GGUF → Q4_K_M | **[UPSTREAM TOOL]** `convert_hf_to_gguf.py` and `llama-quantize` in llama.cpp; no repo script. |
| `llama-server` | **[UPSTREAM TOOL]** OpenAI-compatible `/v1/` API; flags below are from the upstream server README. |
| `ml/serve/embed_server.py` | **Absent.** Use llama.cpp `--embedding` or your own service; `createEmbedderFromEnv` uses the deterministic hashing embedder when `EMBEDDINGS_ENDPOINT` is unset. |
| docker-compose | **Absent.** An operator-authored example is in §7. |
| Deterministic fallback | **[REPO]** rules engine + deterministic patch synthesizer (`ai/patch/synthesizer.ts`), claim-to-field fallback in `src/core/brain/index.ts`, offline hashing embedder (`ai/rag/embedder.ts`), provider chain fallback in `src/core/claude.ts`, output gates in `src/core/ai/output-gates.ts`. |

## 4. Vercel / runtime environment

Set these in the Vercel project (or your self-hosted app environment):

```env
# Requested marker — harmless, but NOT read by the code:
AI_MODE=self

# Effective knobs (REPO):
AI_ADAPTER_MODE=on
CUSTOM_MODEL_ENDPOINT=https://models.example.com/v1/chat/completions
CUSTOM_MODEL_ID=seo-studio-<runId>
CUSTOM_MODEL_API_KEY=<same value as SERVE_API_KEY on the model host>
```

Rules that are enforced in code:

- `CUSTOM_MODEL_ENDPOINT` must be a **public https** URL. `isSafeEmbeddingsEndpoint` + DNS-aware `safeFetch` refuse loopback, private and link-local addresses (`src/core/ai/custom-model.ts`, `src/lib/security/egress.ts`). Point it at the TLS proxy, never at `127.0.0.1:8080`.
- The gateway's `--upstream` is **base URL only**: it appends `/chat/completions` itself (`ml/serve/server.py`). Passing the full completions URL would produce a bad upstream path.
- `CUSTOM_MODEL_ID` must match a `ready` registry entry. The default fallback id `seo-studio-unified` passes the app's local check when absent from the registry, but the gateway will return `404 model_not_found`. Use the promoted id.
- `CUSTOM_MODEL_API_KEY` is sent as `Authorization: Bearer ...`; it must equal `SERVE_API_KEY` (or the `--api-key` value) on the gateway. `UPSTREAM_API_KEY`, if set, is forwarded to the inference server instead.
- `AI_ADAPTER_MODE=off` (default) means the adapter is never called. `shadow` runs it beside the standard chain but returns the standard result. `canary` uses deterministic FNV-1a bucketing over `propertyId || requestId` with `AI_ADAPTER_CANARY_PCT`. The adapter is only eligible for `V1_ADAPTER_TASKS = ["schema_generation", "metadata_generation"]`; all other tasks stay on the standard provider chain (`ai/router.ts`, `src/core/claude.ts`).
- Leave `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_AI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` unset and `ENABLE_FREE_ONLINE_AI=false` to avoid any third-party model call. The keyless Pollinations fallback is strictly opt-in via the literal string `true`; never enable it for a self-hosted deployment.

## 5. Path A — owner's VPS, GGUF Q4_K_M on CPU (default D-027 target)

Run all Python from an isolated venv. **[REPO]** (`docs/ml/GPU_RUNBOOK.md`, `ml/train/README.md`):

```bash
python3 -m venv .venv-ml && source .venv-ml/bin/activate
pip install --dry-run -r ml/requirements-ml.txt   # verify pins first
pip install -r ml/requirements-ml.txt             # unsloth last
```

The gateway itself needs only the standard library, so it can run with bare `python3`.

### 5.1 Dataset, training and adapter export — all real repo commands

```bash
# Governance gates (also run in CI)
npm run train:validate
npm run ml:golden:check

# Dataset export options actually present in this repo
npm run brain:export-lora                                  # scripts/export-lora-dataset.ts
python3 -m ml.train.dataset --out data/sft-dataset.jsonl
python3 -m ml.train.dataset --triples data/lora-dataset.jsonl --require-ready

# Host-split v2 dataset (GPU_RUNBOOK Step 1)
python3 -m ml.train.build_sft \
  --in data/raw/wdc-2024.jsonl=wdc-2024 \
  --in data/raw/wdc-tables-2023.jsonl=wdc-tables-2023 \
  --in data/raw/vault.jsonl=vault \
  --in data/raw/patches.jsonl=patches \
  --in data/raw/triples.jsonl=triples \
  --out data/build/sft-v2.jsonl \
  --report data/build/sft-v2.report.json
cat data/build/sft-v2.report.json       # require hostOverlapCount: 0, goldenHostOverlapCount: 0

# Dry-run then real QLoRA training — dry-run is the default (D-020)
python3 -m ml.train.sft --data data/build/sft-v2.jsonl
python3 -c 'import json; from pathlib import Path; Path("data/build/cfg-1.7b.json").write_text(json.dumps({"base_model": "Qwen/Qwen3-1.7B", "epochs": 3.0}))'
python3 -m ml.train.sft --data data/build/sft-v2.jsonl --config data/build/cfg-1.7b.json --train
```

Outputs: `ml/train/outputs/<runId>/adapter/` and `ml/train/outputs/<runId>.manifest.json`. Weights are gitignored (`*.safetensors`, `*.gguf`, `*.bin`, `ml/**/outputs/`).

Export the adapter off the GPU box to your own private repo — real runbook command:

```bash
huggingface-cli login
export ML_PRIVATE_DATASET_REPO="<owner>/<private-repo>"
huggingface-cli upload "$ML_PRIVATE_DATASET_REPO" \
  ml/train/outputs/<runId>/adapter \
  adapters/v1/<runId> \
  --repo-type dataset --private
```

On the serving host, fetch it into your own storage **[OPERATOR / upstream CLI — check `huggingface-cli download --help` for your version]**:

```bash
mkdir -p /srv/seo-studio/adapters
huggingface-cli download "$ML_PRIVATE_DATASET_REPO" adapters/v1/<runId> \
  --repo-type dataset --local-dir /srv/seo-studio/adapters/<runId>
```

### 5.2 Evaluate and promote — real repo commands

`ml/train/evaluate.py --endpoint` is stdlib-only and writes `{caseId, output}` rows for `ml/eval/run_eval.py`. It takes the model id from `CUSTOM_MODEL_ID`; there is no `--model` flag. Before promotion the gateway will not serve the model, so point the eval directly at the upstream server on the same host (or supply your own temporary `unverified` registry entry — no repo script does that, and `--allow-unverified` is a smoke-test flag only):

```bash
export CUSTOM_MODEL_ID=seo-studio-<runId>

python3 -m ml.train.evaluate \
  --endpoint http://127.0.0.1:8080/v1/chat/completions \
  --out data/build/<runId>-v1-outputs.jsonl
python3 ml/eval/run_eval.py \
  --outputs data/build/<runId>-v1-outputs.jsonl \
  --out data/build/<runId>-v1-report.json

# Eleven-gate promotion; dry-run first (D-023)
python3 -m ml.serve.register \
  --manifest ml/train/outputs/<runId>.manifest.json \
  --report data/build/<runId>-v1-report.json \
  --dry-run
python3 -m ml.serve.register \
  --manifest ml/train/outputs/<runId>.manifest.json \
  --report data/build/<runId>-v1-report.json \
  --active
```

Ship gates from `docs/ml/GPU_RUNBOOK.md` at temperature 0: `schema_generation` `jsonld_valid >= 95%`, `invented_metrics = 0`, no grounding failures; `metadata_generation` `title_budget >= 90%`, no invented metrics; and a strict win over both the untuned base and the free-provider baseline on the same cases. The report is written atomically with a `.bak`; `--force`, `--model-id`, `--registry`, `--golden` and `--allow-failures N` are the other real flags.

### 5.3 Merge the LoRA adapter into the base — **[OPERATOR]**, no repo script

**[UPSTREAM TOOL]** PEFT documents `PeftModel.from_pretrained(base, adapter)` → `merge_and_unload()` → `save_pretrained()`. A minimal operator-supplied script:

```bash
python3 - <<'PY'
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

base = "Qwen/Qwen3-1.7B"                      # must match the manifest base model
adapter = "/srv/seo-studio/adapters/<runId>"
merged = "/srv/seo-studio/merged/<runId>"

model = AutoModelForCausalLM.from_pretrained(base)
model = PeftModel.from_pretrained(model, adapter)
model = model.merge_and_unload()              # assign the return value; it is not in-place
model.save_pretrained(merged)
AutoTokenizer.from_pretrained(adapter).save_pretrained(merged)
PY
```

**Honest caveat:** the repo trains QLoRA. PEFT states that not every PEFT/quantization configuration supports merging (quantized models can raise `ValueError`). If the merge fails, do not fake a merged checkpoint — use the vLLM LoRA path in §6, or retrain without the incompatible quantization. The base model must be Apache-2.0 allow-listed (`ml/train/config.py`); do not change `ml/sources.yaml` to force a model through.

### 5.4 Convert to GGUF and quantize Q4_K_M — **[UPSTREAM TOOL]**, no repo script

Real llama.cpp commands from the upstream converter / quantizer docs:

```bash
git clone --depth 1 https://github.com/ggml-org/llama.cpp /srv/seo-studio/llama.cpp
cd /srv/seo-studio/llama.cpp
python3 -m pip install -r requirements.txt     # converter requirements (upstream)

mkdir -p /srv/seo-studio/gguf
python3 convert_hf_to_gguf.py /srv/seo-studio/merged/<runId> \
  --outfile /srv/seo-studio/gguf/<runId>-f16.gguf \
  --outtype f16
./build/bin/llama-quantize \
  /srv/seo-studio/gguf/<runId>-f16.gguf \
  /srv/seo-studio/gguf/<runId>-Q4_K_M.gguf \
  Q4_K_M
```

Build `llama-server` and `llama-quantize` for your platform following the llama.cpp build guide (`cmake -B build && cmake --build build --config Release`, targets `llama-server` and `llama-quantize`). Quantize from F16/BF16, not from an already quantized file (`--allow-requantize` exists upstream but reduces quality). `.gitignore` already excludes `*.gguf` in this repo; keep the artifacts on your own host, not in git.

### 5.5 Start the upstream — **[UPSTREAM TOOL]**

Real llama.cpp server flags (`-m/--model`, `--host`, `--port`, `-a/--alias`, `-c/--ctx-size`, `--api-key`):

```bash
cd /srv/seo-studio/llama.cpp
./build/bin/llama-server \
  -m /srv/seo-studio/gguf/<runId>-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8080 \
  -a seo-studio-<runId> -c 4096
```

Keep it on loopback. If your build requires an upstream key, pass `--api-key <key>` and set `UPSTREAM_API_KEY` on the gateway. The OpenAI-compatible base URL is `http://127.0.0.1:8080/v1`.

### 5.6 Start the repo gateway — **[REPO]**

From the repository root, so the default `data/models/model_registry.json` resolves:

```bash
cd /path/to/SEO-Studio
export SERVE_API_KEY="$(openssl rand -hex 32)"
python3 -m ml.serve.server --upstream http://127.0.0.1:8080/v1
```

Equivalent explicit form using the real flags from `ml/serve/README.md`:

```bash
SERVE_API_KEY="$SERVE_API_KEY" python3 -m ml.serve.server \
  --host 127.0.0.1 --port 8000 \
  --upstream http://127.0.0.1:8080/v1 \
  --api-key "$SERVE_API_KEY"
```

Options: `--registry <path>`, `--allow-unverified` (legacy smoke tests only; do not use in production), `--adapter /path/to/adapter` (lazy heavy deps; the supported production path is `--upstream`).

### 5.7 HTTPS on the owner's host — **[OPERATOR]**

The gateway speaks plain HTTP; terminate TLS in front of it. Example Caddyfile (Caddy obtains and renews certificates):

```caddyfile
models.example.com {
    reverse_proxy 127.0.0.1:8000
}
```

Do not expose `llama-server` port 8080. Keep the firewall closing it to the internet.

### 5.8 Verify — real endpoint contract

```bash
curl -sS https://models.example.com/health \
  -H "Authorization: Bearer $SERVE_API_KEY"
curl -sS https://models.example.com/v1/models \
  -H "Authorization: Bearer $SERVE_API_KEY"
curl -sS https://models.example.com/v1/chat/completions \
  -H "Authorization: Bearer $SERVE_API_KEY" \
  -H 'content-type: application/json' \
  -d '{"model":"seo-studio-<runId>","messages":[{"role":"user","content":"Return valid JSON-LD for a Hotel."}]}'
```

`/health` must show `upstreamConfigured: true` and your id under `servableModels`. Set `AI_ADAPTER_MODE=on` in Vercel only after that; use `shadow` → `canary` → `on` per `docs/ml/GPU_RUNBOOK.md` Step 6.

## 6. Path B — vLLM with the LoRA adapter on an owner's GPU

**[UPSTREAM TOOL]** real vLLM flags from the LoRA docs (`--enable-lora`, `--lora-modules name=path`, `--host`, `--port`). No merge or GGUF step is needed:

```bash
vllm serve Qwen/Qwen3-1.7B \
  --enable-lora \
  --lora-modules seo-studio-<runId>=/srv/seo-studio/adapters/<runId> \
  --host 127.0.0.1 --port 8001
```

Then point the gateway at `http://127.0.0.1:8001/v1` and keep the same `SERVE_API_KEY`, registry promotion and Vercel env as §5. `--max-lora-rank 16` matches the repo's default `lora_r: 16` in `ml/train/config.py` if you need to set it explicitly. Gate with TLS exactly as in §5.7; never publish vLLM's port.

## 7. Optional docker-compose — **[OPERATOR]**, no repo compose file

This is an operator-authored example, not a checked-in file. Adapt image tags and paths to your host; the gateway command and env names are the real ones from this repo.

```yaml
services:
  llama:
    image: ghcr.io/ggml-org/llama.cpp:server
    volumes:
      - ./gguf:/models:ro
    environment:
      LLAMA_ARG_MODEL: /models/<runId>-Q4_K_M.gguf
      LLAMA_ARG_ALIAS: seo-studio-<runId>
      LLAMA_ARG_CTX_SIZE: 4096
      LLAMA_ARG_PORT: 8080
    ports:
      - "127.0.0.1:8080:8080"

  gateway:
    image: python:3.12-slim
    working_dir: /app
    volumes:
      - .:/app:ro
    environment:
      SERVE_API_KEY: ${SERVE_API_KEY:?set SERVE_API_KEY}
      SERVE_UPSTREAM: http://llama:8080/v1
    command: >
      python3 -m ml.serve.server --host 0.0.0.0 --port 8000
      --upstream http://llama:8080/v1 --api-key ${SERVE_API_KEY}
    ports:
      - "127.0.0.1:8000:8000"

  # Optional embeddings. ml/serve/embed_server.py DOES NOT EXIST in this repo.
  # Use llama.cpp's real --embedding mode with a dedicated embedding GGUF.
  embed:
    image: ghcr.io/ggml-org/llama.cpp:server
    volumes:
      - ./gguf:/models:ro
    environment:
      LLAMA_ARG_MODEL: /models/<embedding-model>.gguf
      LLAMA_ARG_EMBEDDINGS: 1
      LLAMA_ARG_PORT: 8081
    ports:
      - "127.0.0.1:8081:8081"
```

Caddy still terminates public HTTPS for `models.example.com` → `127.0.0.1:8000` (and, if used, a second hostname → `127.0.0.1:8081`). `EMBEDDINGS_ENDPOINT` must be that public HTTPS URL; see §12 for the important limitation about auth.

## 8. Deterministic fallback when no model is available

This is a first-class design property, not a stub:

| Situation | What actually happens **[REPO]** |
|---|---|
| `CUSTOM_MODEL_ENDPOINT` unset / unsafe / model not `ready` | `isCustomModelConfigured()` is false; `seo-studio-tuned` reports `configured: false` and `routeTask` falls through to the standard chain (`ai/router.ts`, `src/core/ai/custom-model.ts`). |
| `AI_ADAPTER_MODE=off` (default) | Adapter never called; standard provider chain used. `shadow` evaluates but returns the standard result; `canary` uses deterministic property/request bucketing. |
| Adapter HTTP/gate failure (including `401`, `403` or `503 upstream_not_configured`) | `tryAdapterForV1Task` records the error and returns `null`; `generateClaudeText` calls `callStandardProviderChain` (`src/core/claude.ts`). Output gates in `src/core/ai/output-gates.ts` reject invented metrics and SERP-budget violations before accepting any tuned output. |
| No provider keys at all and `ENABLE_FREE_ONLINE_AI=false` | `getActiveAiProviderLabel()` reports `Not Configured`; the rules engine, meta/schema tooling and deterministic patch synthesizer still work (`ai/patch/synthesizer.ts`), and unmapped LLM claims are rejected by the claim-to-field provenance gate in `src/core/brain/index.ts`. `callStandardProviderChain` throws `All online AI providers failed: none configured` at the drafting boundary; it does not invent copy. |
| `EMBEDDINGS_ENDPOINT` unset | Offline deterministic hashing embedder (blake2b / FNV hashing trick, L2-normalised) keeps RAG and CI working (`ai/rag/embedder.ts`, `ml/retrieve/embed.py`). There is deliberately no silent fallback *when an endpoint is set* — that would mix vector spaces (D-018). |
| Gateway with no `--upstream` / `--adapter` | `503 upstream_not_configured`; no fabricated completions (D-022). |

For a fully offline deployment, leave every provider key empty, set `ENABLE_FREE_ONLINE_AI=false`, and either leave `CUSTOM_MODEL_ENDPOINT` unset (pure deterministic mode) or point it at your self-hosted gateway per §4.

## 9. CSV (and other) import paths for data you cannot self-generate

A local model cannot measure search volume, KD, live rankings, backlink counts, AI citations or GSC clicks. Bring those in as **measured inputs**; never let the model invent them (`ALLOW_SIMULATED_DATA=0` in `.env.example`, `invented_metrics` checks in `ml/eval/run_eval.py` and `src/core/ai/output-gates.ts`).

### 9.1 Search volume / KD / CPC / intent / group — real CSV ingest

**[REPO]** `src/app/api/ingest/route.ts` accepts `multipart/form-data` with `files[]` (up to 50), a `property` JSON part and an optional `rules` JSON part. `src/lib/engine/parse.ts` reads `.csv/.tsv/.txt/.xlsx/.xls/.json` and auto-detects headers in the first 10 lines. Notable canonical aliases are:

- `keyword`: `keyword`, `keywords`, `top queries`, `query`, `queries`, `search term(s)`, `phrase`, `term`
- `volume`: `volume`, `search volume`, `monthly search volume`, `avg. monthly searches`, `sv`, `monthly volume`, `searches`, `impressions`, `clicks`
- `kd`: `keyword difficulty`, `kw difficulty`, `kd`, `kd %`, `difficulty`, `competition`, …
- `cpc`, `intent`, `group` are also parsed.

Use the Setup UI ("Keyword Data Sources" multi-CSV / paste), or the real route directly:

```bash
# Keyword,Volume,KD,CPC,Intent,Group
curl -sS -X POST http://localhost:3000/api/ingest \
  -F 'files[]=@keywords.csv' \
  -F 'property={"name":"Demo Hotel","city":"Denver","state":"CO","allowedLocations":[],"excludedLocations":[]}'
```

**[REPO]** Google Drive alternative: `POST /api/drive-sync` with `{folderUrlOrId, property, rules}`; it reads CSV/XLSX from the property folder's `01-semrush/` subfolder and needs `GOOGLE_SERVICE_ACCOUNT_B64`. `POST /api/semrush-pull` needs `SEMRUSH_API_KEY` — do not use it in a 100% self-hosted setup; upload the CSV instead.

**Warning:** `clicks` is an alias for *volume* in this parser. Do not feed GSC click CSVs through `/api/ingest` as if they were search volume.

### 9.2 Rankings and backlinks — real but report-oriented, not a CSV→DB importer

**[REPO]** `python3 api/seo_visibility_report.py --template <pptx> --xlsx <xlsx> --output <out.pptx>` (the exact invocation printed by `src/app/api/seo-visibility-report/route.ts` when server-side generation is off). Its keyword sheet looks for columns containing `keyword`/`query`/`search term`, `position`/`rank` and `volume`/`searches` (`api/seo_visibility_report.py`). Workbook names `organic positions`, `referring domains`, `backlinks`, `site audit` are recognised by `property_name_from_xlsx`. There is **no** generic CSV importer that writes rankings or backlinks into storage; the baseline modal (`src/components/SeoBaselineModal.tsx`) accepts manual values, and compiled Sheets doc ids such as `GOOGLE_TEMPLATE_COMPSET_RANK_SHEET_ID` / `GOOGLE_TEMPLATE_BACKLINK_COMP_SHEET_ID` are operator-supplied in `.env.example`. **[OPERATOR]** must own those exports and enter them through the existing UI/routes.

### 9.3 AI citations / GEO visibility — JSON, not CSV

**[REPO]** `POST /api/visibility-suite` with `action: "import_report"` accepts `rawReport` and reads `score ?? citationScore`, `citations ?? mentions`, and `engineBreakdown` (`src/app/api/visibility-suite/route.ts`). It **echoes** an `imported` object back to the caller; this route alone does not persist it. **[OPERATOR]** must convert any CSV export into that JSON shape and wire any storage you need. Alternatively `POST /api/visibility` runs a measured visibility tracker; measured citations require `PERPLEXITY_API_KEY` or `OPENAI_API_KEY`, otherwise the UI reports `not measured` rather than estimating (`.env.example`, `docs/geo/VISIBILITY_TRACKING.md`). Those keys are third-party APIs — leave them unset for 100% self-hosting and supply your own measured snapshot.

### 9.4 GSC clicks / impressions / position — first-party credentials, not CSV

**[REPO]** set `GOOGLE_SERVICE_ACCOUNT_B64` (add the service-account email as a user on the GSC property). `/api/outcomes` calls `getGscSearchAnalytics` for clicks/impressions/CTR/position; `npm run gsc:mcp` runs `python3 api/gsc_server.py` for local MCP access to the same data. There is no CSV→GSC importer. **[OPERATOR]** may export from GSC for offline analysis, but do not remap those clicks into the keyword `volume` column (see §9.1).

## 10. Rollback

- **[REPO]** Instant: set `AI_ADAPTER_MODE=off` in Vercel. All traffic returns to the previous chain with zero redeploy.
- **[REPO]** Server-side: set the model's `status` back to `"retired"` / `"unverified"` and `activeModelId: null` in `data/models/model_registry.json`, or unset `CUSTOM_MODEL_ENDPOINT`. The gateway refuses non-`ready` entries.
- **[REPO]** Never commit weights or client data. Record only numbers produced by `python3 ml/eval/run_eval.py` in `docs/ml/PROGRESS.md`.

## 11. Index of exact real commands found in this repository

```bash
# package.json / docs/ml/GPU_RUNBOOK.md / ml/train/README.md
npm run build
npm run start
npm run train:validate
npm run ml:golden:check
npm run brain:export-lora
python3 -m ml.train.dataset --out data/sft-dataset.jsonl
python3 -m ml.train.dataset --triples data/lora-dataset.jsonl --require-ready
python3 -m ml.train.build_sft --in <file>=<source> --out data/build/sft-v2.jsonl --report data/build/sft-v2.report.json
python3 -m ml.train.sft --data data/build/sft-v2.jsonl
python3 -m ml.train.sft --data data/build/sft-v2.jsonl --config data/build/cfg-1.7b.json --train
python3 -m ml.train.evaluate --endpoint <url> --api-key <key> --out <outputs>.jsonl
python3 ml/eval/run_eval.py --outputs <outputs>.jsonl --out <report>.json
huggingface-cli login
huggingface-cli upload "$ML_PRIVATE_DATASET_REPO" ml/train/outputs/<runId>/adapter adapters/v1/<runId> --repo-type dataset --private
npm run gsc:mcp                       # python3 api/gsc_server.py
python3 api/seo_visibility_report.py --template <pptx> --xlsx <xlsx> --output <out.pptx>

# ml/serve/README.md, ml/serve/server.py, ml/serve/register.py
python3 -m ml.serve.server --host 127.0.0.1 --port 8000 --upstream https://inference.example.com/v1
python3 -m ml.serve.server --adapter /path/to/adapter
python3 -m ml.serve.server --upstream ... --allow-unverified
SERVE_API_KEY=... python3 -m ml.serve.server --upstream ...
python3 -m ml.serve.server --upstream http://127.0.0.1:8080/v1
python3 -m ml.serve.register --manifest <manifest>.json --report <report>.json --dry-run
python3 -m ml.serve.register --manifest <manifest>.json --report <report>.json --active
```

Real gateway flags: `--host`, `--port`, `--registry`, `--upstream`, `--adapter`, `--allow-unverified`, `--api-key`. Real gateway env: `SERVE_UPSTREAM`, `SERVE_API_KEY`, `UPSTREAM_API_KEY`. Real register flags: `--manifest`, `--report`, `--registry`, `--golden`, `--model-id`, `--allow-failures`, `--active`, `--force`, `--dry-run`.

## 12. Explicit gaps you must fill

1. Train and promote a genuine adapter; no `ready` model exists in the checked-in registry.
2. Supply the merge script, GGUF conversion/quantization build and private storage for weights (PEFT / llama.cpp commands above).
3. Supply the TLS reverse proxy, DNS, firewall and secret management for `SERVE_API_KEY` / `CUSTOM_MODEL_API_KEY`.
4. Supply a docker-compose file if you want containers; none exists in the repo.
5. Supply `ml/serve/embed_server.py` if you specifically want that filename; it is referenced in docs but absent. The supported alternative here is llama.cpp `--embedding`. Note that `createEmbedderFromEnv` reads only `EMBEDDINGS_ENDPOINT` — it does **not** read an embeddings API key from env; `createHttpEmbedder(endpoint, {apiKey})` supports one only for direct callers. Keep your embedding endpoint on a trusted network or proxy auth outside the app.
6. Supply your own measured keyword/ranking/backlink/citation/GSC exports; the model must never invent them.
