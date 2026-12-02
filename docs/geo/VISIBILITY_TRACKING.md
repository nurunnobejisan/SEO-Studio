# AI visibility tracking

Track whether buyer prompts mention the brand and which domains the answer
cites. This is a **measurement** layer; it is not a rank tracker.

## Provider matrix

> **3.2.0 self-hosted & egress contract:** `src/core/visibility/adapters.ts` marks hosted provider adapters (`ChatGPT`, `Claude`, `Perplexity`, `Gemini`) `configured: false` / `unavailable` without making outbound calls, even if legacy env vars are present (`docs/SELF_HOSTED_AI.md` §8). Use CSV citation imports (`POST /api/visibility` with `csv`) or the Bangla/English/Banglish runner (`python/geo_visibility/`, `/api/ai-visibility/run`).

| Surface | Key | Status |
| --- | --- | --- |
| ChatGPT | `OPENAI_API_KEY` | Adapter enabled when set |
| Claude | `ANTHROPIC_API_KEY` | Adapter enabled when set |
| Perplexity | `PERPLEXITY_API_KEY` | Adapter enabled when set |
| Gemini | `GEMINI_API_KEY` or `GOOGLE_AI_API_KEY` | Adapter enabled when set |
| Google AI Overviews | — | Always `unavailable`; no official API |

Provider calls are capped per day:

- `VISIBILITY_DAILY_CALL_CAP` (default 60)
- `VISIBILITY_DAILY_COST_CAP_USD` (default 3)

Model overrides: `OPENAI_VISIBILITY_MODEL`, `ANTHROPIC_VISIBILITY_MODEL`,
`PERPLEXITY_MODEL`, `GEMINI_VISIBILITY_MODEL`. Web-search grounding can be
disabled with `OPENAI_WEB_SEARCH=false` or `ANTHROPIC_WEB_SEARCH=false` when a
key cannot use the tool; the answer is then not search-grounded and should be
treated accordingly.

## Endpoints

- `GET /api/visibility` — adapter status and recent runs.
- `POST /api/visibility` — run a prompt set:

```json
{
  "targetUrl": "https://examplehotel.com",
  "brand": "Example Hotel",
  "mode": "hotel",
  "city": "Denver",
  "category": "boutique hotel",
  "competitorDomains": ["rival.example"],
  "maxPrompts": 8
}
```

- `GET /api/visibility?targetUrl=...` — recent run summaries.
- `GET /api/visibility/gaps?targetUrl=...` — gaps and approval-gated patch plans.

All endpoints require the operator session.

## Storage

Runs are appended to `SEO_STUDIO_DATA_DIR/runs.jsonl` (default: OS temp dir).
Production should back this with Supabase or a KV store; the interface is three
functions in `src/core/visibility/store.ts`.

## Honesty rules

- Brand mention matching is deterministic text search, not an LLM judge.
- Competitor domains come from the operator. We never guess competitors.
- `mentioned: false` = an answer was measured and the brand was absent.
- `mentioned: null` = no provider answer was measured.
- A prompt is a gap only if at least one provider answered.
- Patch plans are `pending_approval`; nothing is applied automatically.

## Single GEO visibility score (issue #24)

`src/core/visibility/score.ts` adds one provenance-typed score without changing
the per-provider results above:

- On-page readiness is the existing `estimated` citability heuristic, supplied
  by an optional `pageSnapshot` on `POST /api/visibility` (40% weight).
- Provider mention rate is `measured` from answers that were actually returned
  (60% weight). When no page snapshot is supplied the score is provider-only.
- With no measured provider answer the score is `null` with an `unavailable`
  reason — never `0`, which would wrongly claim a measured absence.
- Google AI Overviews remains `unavailable` with its existing reason; no
  provider metric is relabelled as measured when it was not measured.
- `GET/POST /api/visibility` and the AI Visibility Connector page show the
  score additively. `recommendations` mirror the existing `pending_approval`,
  `autoApply: false` gap plans; no new fix path is introduced.
