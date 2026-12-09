---
name: keyword-research
description: Discover keyword ideas and refresh provider metrics in a local SEO-Studio project.
---

# Keyword research

1. Call `list_projects` and `get_project_context` to confirm the project and its domain.
2. Ask the user for a seed topic and target market if they are not already specified.
3. Call `research_keywords` once for the seed. Review suggestions before saving more.
4. Use `get_keyword_metrics` for batches of at most 700 saved terms. Do not send repeated single-keyword requests when a batch will work.
5. Keep provider-returned values distinct from estimates and do not fill missing volume or difficulty with invented numbers.
6. Summarize the saved keywords and note that DataForSEO usage may consume the user's account credits.
