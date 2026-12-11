# SEO-Studio Local MCP Server

This stdio MCP server keeps project context and saved keywords in the gitignored `.seo-studio/local-mcp.json` file at the repository root by default. It does not use a shared database. Set `SEO_STUDIO_MCP_STATE` to choose another path.

**Zero API keys are required.** Every data tool calls the local SEO-Studio server's built-in native engines over loopback (`SEO_STUDIO_API_BASE`, default `http://localhost:3000`): keyword discovery crawls pages with the self-hosted discovery engine, domain/link/prompt analysis uses the native on-page analyzer, and audits use the deterministic full-audit route. Start the web app first (`npm run dev` at the repo root), then start this server:

1. From `packages/mcp-server`, run `npm install` and `npm run dev` to start it directly, or `npm run build` and `npm start` for the compiled server.
2. Add an MCP entry to Claude Code, Cursor, or Antigravity. Replace the path with the absolute path to this checkout:

```json
{
  "mcpServers": {
    "seo-studio": {
      "command": "npm",
      "args": ["--prefix", "/absolute/path/to/SEO-Studio/packages/mcp-server", "run", "dev"],
      "env": {
        "SEO_STUDIO_MCP_STATE": "/absolute/path/to/SEO-Studio/.seo-studio/local-mcp.json"
      }
    }
  }
}
```

The first run creates a local `Default` project. The MCP workspace file and browser IndexedDB are separate local stores; use the browser workspace's projects-only backup export (Project Context → Workspace backup) to move browser data as JSON.

## Tools

| Tool | What it does | Keys needed |
|---|---|---|
| `list_projects`, `get_project_context`, `update_project_context`, `save_keywords` | Local project state file | None |
| `research_keywords` | Native crawl keyword discovery for a domain, saved to the project | None |
| `analyze_domain`, `get_link_graph` | Live homepage signals / link graph via `/api/native-analyze` | None |
| `run_site_audit` | Deterministic full audit via `/api/full-audit` | None |
| `analyze_prompt_coverage` | Deterministic prompt-vs-page coverage via `/api/native-analyze` (no LLM) | None |
| `generate_seo_report` | JSON summary from local project data | None |

External SERP/backlink indexes and LLM comparisons are deliberately not offered: they require provider APIs, and SEO-Studio never fabricates those metrics.
