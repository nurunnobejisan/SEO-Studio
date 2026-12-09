---
name: competitor-analysis
description: Compare a project domain with user-selected competitors using local SEO-Studio tools.
---

# Competitor analysis

1. Read the selected project's domain and competitor list with `get_project_context`.
2. Confirm the target market and which competitors to include.
3. Use `get_ranked_keywords` for the project domain and each selected competitor.
4. Compare returned keywords and identify gaps only where provider results support them.
5. Mark missing data as unavailable. Do not infer traffic, rankings, or search volume from the domain name alone.
6. Save only agreed terms with `save_keywords` and summarize the provider calls made.
