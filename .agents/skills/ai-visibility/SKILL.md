---
name: ai-visibility
description: Score prompt coverage against a live page with deterministic on-page evidence. No LLM, no API keys.
---

# AI visibility (prompt coverage)

1. Ask which exact prompt and page URL the user wants to analyze.
2. Call `analyze_prompt_coverage` with the user-provided prompt (and projectId if context domain/brand should be used locally).
3. Report the result as on-page evidence: term coverage, heading matches, missing terms, and recommendations. Never present it as an LLM answer or a verified citation.
4. Project context stays local; only the prompt and target URL are sent to the local SEO-Studio API on localhost.
5. Save prompts or results only when the user asks to track them.
