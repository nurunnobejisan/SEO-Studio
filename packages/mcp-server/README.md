# SEO-Studio Local MCP Server

This stdio MCP server keeps project context and saved keywords in the gitignored `.seo-studio/local-mcp.json` file at the repository root by default. It does not use a shared database. Set `SEO_STUDIO_MCP_STATE` to choose another path.

## Setup

1. Copy the root `.env.example` to `.env` and set `DATAFORSEO_API_KEY` and, when using AI visibility, `OPENROUTER_API_KEY`.
2. From `packages/mcp-server`, run `npm install` and `npm run dev` to start it directly, or `npm run build` and `npm start` for the compiled server.
3. Add an MCP entry to Claude Code, Cursor, or Antigravity. Replace the path with the absolute path to this checkout:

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

The first run creates a local `Default` project. Provider keys are read from the local `.env` and are not written to the MCP workspace file. Provider calls use a fixed upstream host and a short endpoint allowlist. `run_site_audit` calls only an SEO-Studio server on localhost.

The MCP workspace file and browser IndexedDB are separate local stores. To move browser workspace data, use Settings → Keys & workspace backup; import the data into the MCP file only through an explicit future sync tool.
