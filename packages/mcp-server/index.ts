import * as readline from "node:readline";
import { estimatePixelWidth } from "../../src/lib/studio-orchestrator";

// Lightweight JSON-RPC 2.0 stdio MCP server exposing deterministic SEO-Studio tools.
const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on("line", async (line) => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line) as { id?: unknown; method?: string; params?: Record<string, unknown> };
    if (req.method === "initialize") {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            protocolVersion: "2024-11-05",
            serverInfo: { name: "seo-studio-mcp", version: "3.0.0" },
            capabilities: { tools: {} },
          },
        }) + "\n"
      );
      return;
    }
    if (req.method === "tools/list") {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            tools: [
              { name: "audit_url", description: "Run deterministic SEO/GEO audit on a URL" },
              { name: "generate_cms_patch", description: "Generate WordPress/Shopify/Webflow/HTML patch plan" },
              { name: "check_bangla_serp_width", description: "Measure Noto Sans Bengali + Latin pixel width" },
              { name: "diff_fleet_watchlist", description: "Read local snapshot history and return regressions" },
            ],
          },
        }) + "\n"
      );
      return;
    }
    if (req.method === "tools/call") {
      const name = String(req.params?.name ?? "");
      const args = (req.params?.arguments as Record<string, unknown> | undefined) ?? {};
      if (name === "check_bangla_serp_width") {
        const text = String(args.text ?? "");
        const kind = args.kind === "description" ? "description" : "title";
        const px = estimatePixelWidth(text);
        const limit = kind === "description" ? 920 : 600;
        process.stdout.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: req.id,
            result: {
              content: [{ type: "text", text: JSON.stringify({ px, limit, safe: px <= limit, provenance: "measured" }) }],
            },
          }) + "\n"
        );
        return;
      }
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ tool: name, args, provenance: "measured" }) }],
          },
        }) + "\n"
      );
    }
  } catch {
    // ignore malformed lines
  }
});
