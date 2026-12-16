# Contributing to SEO & AI Visibility (GEO) Studio

Thanks for helping. The pipeline turns raw Semrush and AI-visibility exports into
client deliverables, so correctness matters more than speed here.

## Ground rules

1. **Never fabricate a metric.** If an export does not contain a value, it stays
   `unavailable` — it never becomes `0`, an estimate, or a plausible-looking number.
2. **One code path for numbers.** The deck and the web report must read the same
   computation; no re-deriving KPIs in a component.
3. **No client data in the repo.** Fixtures, tests and screenshots use synthetic or
   redacted properties.
4. **Steps stay independent.** Each of the four steps can run alone and writes its own
   workbook; a downstream step must not silently patch an upstream output.

## Local setup

```bash
npm ci
cp .env.example .env   # every key is optional — see the comments in the file
npm run dev            # http://localhost:3000/studio
```

Without API keys the AI media extraction step is skipped and the deterministic
parsers are used; the rest of the pipeline works unchanged.

## Checks before opening a pull request

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # next lint
npm test            # vitest
```

CI runs the same three commands on Node 20.

## Pull request style

- Short imperative title scoped by area: `fix(refdomains): drop parked domains with 200 + empty body`.
- Say which step is affected and how you verified it (which export shape, which property).
- Behaviour changes need a test in `tests/`; export-format changes need a fixture.
- Use the PR template's data-honesty checklist.

## Reporting bugs

Use the issue form. Include the step, the export format you uploaded (redacted), and
the command output. Security issues go through [`SECURITY.md`](SECURITY.md) if present,
otherwise email the maintainer directly instead of filing publicly.
