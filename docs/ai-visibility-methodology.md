# AI Visibility — Methodology and Limitations

SEO Studio's AI Visibility dimension measures whether a business appears and
gets cited in AI assistant answers to Bangla, English and Banglish queries.
It extends the GEO-readiness dimension from "is the page ready?" to "is the
brand actually being recommended?".

## What is measured

- **Mention rate** — fraction of runs (N=3 per cell) in which the brand
  name or an alias appears in the assistant's answer.
- **First-mention share** — fraction of runs in which this brand is the
  first mentioned among the tracked entities.
- **Citation share** — fraction of runs in which the brand's official
  domain is cited as a source.
- **Language gap** — spread of mention rate across `en` / `bn` / `banglish`
  for the same intent. A large gap means the brand is recommended in one
  script but not another.

## How a run works

1. For each intent in the pack's `queries.yaml`, take its `en`, `bn` and
   `banglish` variants.
2. For each variant, query each configured provider (OpenAI web search,
   Perplexity Sonar, Gemini with Search grounding) **N = 3 times**.
3. Store every raw answer (text + citations) under
   `data/geo_visibility/runs/` so every number links to its source.
4. Detect mentions per entity using normalized alias matching across
   scripts (Bangla, English, Banglish).
5. Aggregate into metrics per entity × provider × language × week.

## Limitations (read before acting on the numbers)

- **Non-determinism**: model answers vary between runs. We report mean +
  range across N=3, never a single run as fact.
- **Model versions**: results are tied to a specific model version and a
  specific date. Re-running later is not a like-for-like comparison.
- **Location bias**: providers may bias by region/IP. Runs are executed from
  a fixed location; cross-region variance is not measured.
- **Provider differences**: OpenAI, Perplexity and Gemini use different
  search backends and citation formats; numbers are not directly comparable
  across providers.
- **Alias coverage**: mention detection depends on the alias list in
  `entities.yaml`. A brand mentioned under an unlisted alias is missed
  (reported as "not measured", not 0).
- **No fabricated numbers**: any metric that cannot be computed from stored
  raw answers is reported as "not measured".

## Data rule

Core data rule: measure, label, or leave blank. Never invent a number.
Anything not measured shows "not measured", never 0.
