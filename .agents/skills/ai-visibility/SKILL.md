---
name: ai-visibility
description: Compare a user-provided prompt across OpenRouter models without silently sending stored project context.
---

# AI visibility

1. Ask which exact prompt and models the user wants to query.
2. Project context stays local by default. Never set `includeProjectContext: true` unless the user explicitly asks to include the saved context in this provider request.
3. Tell the user that OpenRouter calls send the prompt to the selected model provider and may use the user's provider account.
4. Call `check_ai_visibility` with the user-provided prompt and models.
5. Describe mentions and URLs found in the response as text-level signals; do not claim independently verified citations unless they were checked.
6. Save prompts or results only when the user asks to track them.
