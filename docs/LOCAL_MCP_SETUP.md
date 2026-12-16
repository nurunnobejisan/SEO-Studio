# Local MCP Setup (Chrome DevTools & GSC)

1. Install Chrome and Node.js 22+.
2. Use `.mcp.json` in the repository root with your MCP-compatible editor/agent:
   - `chrome-devtools`: runs `npx -y chrome-devtools-mcp@latest` for live rendered-DOM, `renderedWidth`/`renderedHeight`, console errors, and network waterfall audits.
   - `gsc`: runs `npx -y mcp-server-gsc` for local Google Search Console queries.
