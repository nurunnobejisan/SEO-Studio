---
name: competitor-analysis
description: Compare a project domain with user-selected competitors using native on-page analysis. Zero API keys.
---

# Competitor analysis

1. Read the selected project's domain and competitor list with `get_project_context`.
2. Confirm which competitors to include.
3. Use `analyze_domain` for the project domain and each selected competitor, and `research_keywords` where term-level comparison helps.
4. Compare top terms, headings, and structured data; identify gaps only where page evidence supports them.
5. Mark missing data as unavailable. Do not infer traffic, rankings, or search volume from a domain name — those need a provider index and are not measured here.
6. Save only agreed terms with `save_keywords` and summarize the native analyses run (no provider calls are made).
