"use client";

import * as React from "react";
import { Copy, Download, ExternalLink, FileText, Globe, Loader2, Network, Printer } from "lucide-react";
import { InlineAlert, PanelCard } from "@/components/data/index";
import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui/index";
import { ToolOutputActions, downloadTextFile } from "./ToolActions";

type DeliverablePage = { heading: string; pageLabel: string; url: string; jsonLdScript: string };
type Deliverable = {
  brandName: string;
  primaryUrl: string;
  crawlSummary: Array<{ url: string; status: string; selectedTypes: string[]; reason: string }>;
  definition: { intro: string; points: Array<{ title: string; body: string }> };
  pages: DeliverablePage[];
  implementationChecklist: string[];
  verifyItems: string[];
};
type ApiOk = { ok: true; markdown: string; deliverable?: Deliverable; crawledUrls: string[]; crawledCount: number };
type ApiErr = { error?: string; issues?: string[]; detail?: string };

type GraphNode = { id: string; label: string; type: string; x: number; y: number };
type GraphEdge = { from: string; to: string; label: string };

function extractGraph(script: string): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const m = script.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return { nodes: [], edges: [] };
  try {
    const obj = JSON.parse(m[1]) as Record<string, unknown>;
    const items: Array<Record<string, unknown>> = Array.isArray(obj["@graph"])
      ? (obj["@graph"] as Array<Record<string, unknown>>)
      : [obj];
    const nodes: GraphNode[] = items.map((it, i) => {
      const type = Array.isArray(it["@type"]) ? (it["@type"] as string[]).join("|") : String(it["@type"] || "Thing");
      const id = String(it["@id"] || it["url"] || `${type}-${i}`);
      const label = String(it["name"] || it["headline"] || type);
      const col = i % 4;
      const row = Math.floor(i / 4);
      return { id, label: label.slice(0, 28), type, x: 90 + col * 220, y: 60 + row * 110 };
    });
    const byId = new Set(nodes.map((n) => n.id));
    const edges: GraphEdge[] = [];
    items.forEach((it, i) => {
      const from = nodes[i]?.id;
      if (!from) return;
      for (const [k, v] of Object.entries(it)) {
        if (k.startsWith("@")) continue;
        const vals = Array.isArray(v) ? v : [v];
        for (const val of vals) {
          if (val && typeof val === "object" && "@id" in (val as Record<string, unknown>)) {
            const to = String((val as Record<string, unknown>)["@id"]);
            if (byId.has(to) && to !== from) edges.push({ from, to, label: k });
          }
          if (typeof val === "string" && byId.has(val) && val !== from && val.startsWith("http")) {
            edges.push({ from, to: val, label: k });
          }
        }
      }
    });
    return { nodes, edges };
  } catch {
    return { nodes: [], edges: [] };
  }
}

function GraphView({ script }: { script: string }) {
  const { nodes, edges } = React.useMemo(() => extractGraph(script), [script]);
  if (nodes.length === 0) return <div className="text-sm text-muted-foreground">No @graph nodes detected in this JSON-LD.</div>;
  const width = Math.max(900, ...nodes.map((n) => n.x + 120));
  const height = Math.max(260, ...nodes.map((n) => n.y + 80));
  const pos = new Map(nodes.map((n) => [n.id, n]));
  return (
    <div className="overflow-auto rounded-md border bg-background">
      <svg width={width} height={height} role="img" aria-label="Schema knowledge graph">
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="rgb(100,116,139)" />
          </marker>
        </defs>
        {edges.map((e, i) => {
          const a = pos.get(e.from); const b = pos.get(e.to);
          if (!a || !b) return null;
          return (
            <g key={i}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgb(148,163,184)" strokeWidth="1.5" markerEnd="url(#arrow)" />
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} fontSize="10" fill="rgb(100,116,139)">{e.label}</text>
            </g>
          );
        })}
        {nodes.map((n) => (
          <g key={n.id} transform={`translate(${n.x - 80},${n.y - 28})`}>
            <rect width="160" height="56" rx="10" fill="rgb(15,23,42)" stroke="rgb(51,65,85)" />
            <text x="80" y="22" textAnchor="middle" fontSize="11" fill="rgb(226,232,240)">{n.type.slice(0, 22)}</text>
            <text x="80" y="40" textAnchor="middle" fontSize="10" fill="rgb(148,163,184)">{n.label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function SchemaDeliverableTool() {
  const [url, setUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ApiOk | null>(null);
  const [activeTab, setActiveTab] = React.useState("overview");

  const onGenerate = async () => {
    setError(null);
    setResult(null);
    const trimmed = url.trim();
    if (!trimmed) { setError("Enter a website URL."); return; }
    setLoading(true);
    try {
      const res = await fetch("/api/tools/schema-deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed, notes: notes.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as ApiOk & ApiErr;
      if (!res.ok || !("ok" in data) || !data.ok) {
        const msg = data.error || `Request failed (${res.status})`;
        const issues = Array.isArray(data.issues) ? `\n- ${data.issues.join("\n- ")}` : "";
        setError(msg + issues);
        return;
      }
      setResult(data);
      setActiveTab("overview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  };

  const downloadMarkdown = () => {
    if (!result) return;
    const blob = new Blob([result.markdown], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "schema-optimization-deliverable.md";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const exportGoogleDocsHtml = () => {
    if (!result?.deliverable) return;
    const d = result.deliverable;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const sections = d.pages.map((p) => `
      <section style="page-break-before:always">
        <h1>${esc(p.heading)}</h1>
        <p><strong>${esc(p.pageLabel)} Page Schema</strong></p>
        <p>URL: <a href="${esc(p.url)}">${esc(p.url)}</a></p>
        <hr/>
        <pre style="white-space:pre-wrap;background:#f6f8fa;padding:12px;border:1px solid #ddd">${esc(p.jsonLdScript)}</pre>
      </section>`).join("\n");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.brandName)} - Schema Optimization</title></head>
    <body style="font-family:Arial,sans-serif;max-width:900px;margin:40px auto;line-height:1.5">
      <h1>${esc(d.brandName)} - Schema Optimization</h1>
      <p>URL: <a href="${esc(d.primaryUrl)}">${esc(d.primaryUrl)}</a></p>
      <h2>Definitions</h2>
      <p>${esc(d.definition.intro)}</p>
      <ol>${d.definition.points.map((pt) => `<li><strong>${esc(pt.title)}:</strong> ${esc(pt.body)}</li>`).join("")}</ol>
      <h2>Crawl Summary</h2>
      <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:12px">
        <tr><th>URL</th><th>Status</th><th>Selected Types</th><th>Why</th></tr>
        ${d.crawlSummary.map((r) => `<tr><td>${esc(r.url)}</td><td>${esc(r.status)}</td><td>${esc(r.selectedTypes.join(", "))}</td><td>${esc(r.reason)}</td></tr>`).join("")}
      </table>
      ${sections}
      <section style="page-break-before:always">
        <h1>Implementation & QA Checklist</h1>
        <ul>${d.implementationChecklist.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
        ${d.verifyItems.length ? `<h2>Items to Verify</h2><ul>${d.verifyItems.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}
      </section>
    </body></html>`;
    downloadTextFile(html, "schema-optimization-deliverable-gdocs.html", "text/html;charset=utf-8");
  };

  const printPdf = () => {
    if (!result) return;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = result.markdown.split("\n").map((line) => {
      if (line.startsWith("# ")) return `<h1>${esc(line.slice(2))}</h1>`;
      if (line.startsWith("## ")) return `<h2>${esc(line.slice(3))}</h2>`;
      if (line.startsWith("- ")) return `<li>${esc(line.slice(2))}</li>`;
      if (line.startsWith("| ")) return `<div class="row">${esc(line)}</div>`;
      if (line.trim() === "-----") return `<hr/>`;
      if (line.trim() === "") return "<br/>";
      if (line.includes("<script")) return line;
      return `<p>${esc(line)}</p>`;
    }).join("\n");
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>Schema Optimization Deliverable</title>
      <style>body{font-family:Arial,sans-serif;max-width:900px;margin:40px auto;padding:0 24px;color:#111;line-height:1.5}
      h1{font-size:28px;margin:24px 0 8px}h2{font-size:20px;margin:20px 0 8px}p,li,div.row{font-size:13px;margin:4px 0}
      hr{border:none;border-top:1px solid #ccc;margin:16px 0}.script{background:#f6f8fa;border:1px solid #ddd;padding:12px;border-radius:6px;font-family:ui-monospace,monospace;font-size:11px;white-space:pre-wrap}</style></head>
      <body>${html.replace(/(<script[\s\S]*?<\/script>)/gi, '<pre class="script">$1</pre>')}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { w.print(); }, 500);
  };

  const pages = result?.deliverable?.pages ?? [];
  const activePage = pages.find((p) => p.url === activeTab) || pages[0];

  return (
    <PanelCard
      title="Schema Optimization Studio (Live Crawl → @graph → Multi-Tab Export)"
      subtitle="Enter a URL. The app crawls real pages, generates a grounded Schema.org deliverable, shows a live site preview + knowledge graph, and exports multi-tab docs."
      actions={<Globe className="h-4 w-4 text-muted-foreground" />}
    >
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" aria-label="Target website URL" />
          <Button onClick={onGenerate} disabled={loading} icon={loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}>
            {loading ? "Crawling & Generating..." : "Generate Deliverable"}
          </Button>
        </div>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes (business type, address/phone, must-include pages, etc.)" rows={2} />

        {error && <InlineAlert variant="error" title="Generation failed" description={error} />}
        {loading && <InlineAlert variant="notice" title="Working" description="Crawling the site and generating the schema deliverable. This can take up to a minute." />}

        {result && (
          <div className="space-y-4">
            <InlineAlert variant="success" title={`Deliverable generated (${result.crawledCount} pages crawled)`} description={result.crawledUrls.join(" • ")} />

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={downloadMarkdown} icon={<Download className="h-4 w-4" />}>Download .md</Button>
              <Button variant="secondary" size="sm" onClick={printPdf} icon={<Printer className="h-4 w-4" />}>Print / Save as PDF</Button>
              <Button variant="secondary" size="sm" onClick={exportGoogleDocsHtml} icon={<ExternalLink className="h-4 w-4" />}>Export Google Docs (.html)</Button>
              <ToolOutputActions content={result.markdown} filename="schema-optimization-deliverable.md" mimeType="text/markdown;charset=utf-8" />
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              <PanelCard title="Live Website Preview" subtitle="Live view of the target URL (may be blocked by site X-Frame-Options).">
                <div className="space-y-2">
                  <div className="text-xs text-muted-foreground break-all">{url || result.deliverable?.primaryUrl}</div>
                  { (url || result.deliverable?.primaryUrl) ? (
                    <iframe title="Live site preview" src={url || result.deliverable?.primaryUrl} className="h-[420px] w-full rounded-md border bg-white" />
                  ) : null}
                </div>
              </PanelCard>

              <PanelCard title="Knowledge Graph (Schema.org @graph)" subtitle="Visual view of entities and @id links for the selected page schema.">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground"><Network className="h-3.5 w-3.5" /> {activePage ? activePage.heading : "No page selected"}</div>
                  {activePage ? <GraphView script={activePage.jsonLdScript} /> : <div className="text-sm text-muted-foreground">Generate a deliverable to see the graph.</div>}
                </div>
              </PanelCard>
            </div>

            {pages.length > 0 && (
              <PanelCard title="Multi-Tab Schema Deliverable" subtitle="Each tab is a page-specific schema deliverable (Google Docs-style sections).">
                <Tabs value={activeTab === "overview" ? (pages[0]?.url ?? "overview") : activeTab} onValueChange={setActiveTab}>
                  <TabsList className="flex flex-wrap h-auto">
                    {pages.map((p) => (
                      <TabsTrigger key={p.url} value={p.url} className="text-xs">{p.heading}</TabsTrigger>
                    ))}
                  </TabsList>
                  {pages.map((p) => (
                    <TabsContent key={p.url} value={p.url} className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm">
                          <div className="font-medium">{p.pageLabel} Page Schema</div>
                          <a className="text-xs text-muted-foreground underline break-all" href={p.url} target="_blank" rel="noreferrer">{p.url}</a>
                        </div>
                        <Button variant="secondary" size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={() => void navigator.clipboard.writeText(p.jsonLdScript)}>
                          Copy JSON-LD
                        </Button>
                      </div>
                      <Textarea value={p.jsonLdScript} readOnly rows={18} className="font-mono text-xs" />
                    </TabsContent>
                  ))}
                </Tabs>
              </PanelCard>
            )}

            <PanelCard title="Full Deliverable (Markdown)" subtitle="Complete exportable document.">
              <Textarea value={result.markdown} readOnly rows={20} className="font-mono text-xs" />
            </PanelCard>
          </div>
        )}
      </div>
    </PanelCard>
  );
}
