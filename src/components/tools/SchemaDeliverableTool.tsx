"use client";

import * as React from "react";
import { Download, FileText, Globe, Loader2, Printer } from "lucide-react";
import { InlineAlert, PanelCard } from "@/components/data/index";
import { Button, Input, Textarea } from "@/components/ui/index";
import { ToolOutputActions } from "./ToolActions";

type ApiOk = {
  ok: true;
  markdown: string;
  crawledUrls: string[];
  crawledCount: number;
};
type ApiErr = { error?: string; issues?: string[]; detail?: string };

export function SchemaDeliverableTool() {
  const [url, setUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ApiOk | null>(null);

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

  const printPdf = () => {
    if (!result) return;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    // basic markdown-to-html for headings/bullets/paragraphs; keep script blocks intact
    const html = result.markdown
      .split("\n")
      .map((line) => {
        if (line.startsWith("# ")) return `<h1>${esc(line.slice(2))}</h1>`;
        if (line.startsWith("## ")) return `<h2>${esc(line.slice(3))}</h2>`;
        if (line.startsWith("### ")) return `<h3>${esc(line.slice(4))}</h3>`;
        if (line.startsWith("- ")) return `<li>${esc(line.slice(2))}</li>`;
        if (line.startsWith("| ")) return `<div class="row">${esc(line)}</div>`;
        if (line.trim() === "-----") return `<hr/>`;
        if (line.trim() === "") return "<br/>";
        if (line.includes("<script")) return line; // keep script tags
        return `<p>${esc(line)}</p>`;
      })
      .join("\n");
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>Schema Optimization Deliverable</title>
      <style>
        body{font-family:Arial,Helvetica,sans-serif;max-width:900px;margin:40px auto;padding:0 24px;color:#111;line-height:1.5}
        h1{font-size:28px;margin:24px 0 8px} h2{font-size:20px;margin:20px 0 8px} h3{font-size:16px;margin:16px 0 6px}
        p,li,div.row{font-size:13px;margin:4px 0} pre,code{white-space:pre-wrap;word-break:break-word;font-size:12px}
        hr{border:none;border-top:1px solid #ccc;margin:16px 0}
        .script{background:#f6f8fa;border:1px solid #ddd;padding:12px;border-radius:6px;font-family:ui-monospace,monospace;font-size:11px;white-space:pre-wrap}
      </style></head><body>${html.replace(/(<script[\s\S]*?<\/script>)/gi, '<pre class="script">$1</pre>')}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => { w.print(); }, 500);
  };

  return (
    <PanelCard
      title="Schema Optimization Deliverable (URL → Crawl → Full Doc)"
      subtitle="Paste a URL. We crawl key pages, detect real content, and generate a full Schema Optimization deliverable (Morrison-style) grounded to crawled facts."
      actions={<Globe className="h-4 w-4 text-muted-foreground" />}
    >
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            aria-label="Target website URL"
          />
          <Button onClick={onGenerate} disabled={loading} icon={loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}>
            {loading ? "Crawling & Generating..." : "Generate Deliverable"}
          </Button>
        </div>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional notes (business type, address/phone, must-include pages, etc.)"
          rows={2}
        />

        {error && <InlineAlert variant="error" title="Generation failed" description={error} />}
        {loading && (
          <InlineAlert variant="notice" title="Working" description="Crawling the site and generating the schema deliverable. This can take up to a minute." />
        )}

        {result && (
          <div className="space-y-3">
            <InlineAlert
              variant="success"
              title={`Deliverable generated (${result.crawledCount} pages crawled)`}
              description={result.crawledUrls.join(" • ")}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={downloadMarkdown} icon={<Download className="h-4 w-4" />}>
                Download .md
              </Button>
              <Button variant="secondary" size="sm" onClick={printPdf} icon={<Printer className="h-4 w-4" />}>
                Print / Save as PDF
              </Button>
              <ToolOutputActions content={result.markdown} filename="schema-optimization-deliverable.md" mimeType="text/markdown;charset=utf-8" />
            </div>
            <Textarea value={result.markdown} readOnly rows={24} className="font-mono text-xs" />
          </div>
        )}
      </div>
    </PanelCard>
  );
}
