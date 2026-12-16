"use client";

import * as React from "react";
import { Download, FileUp, Image as ImageIcon, Loader2 } from "lucide-react";

interface RenderedPage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

declare global {
  interface Window {
    pdfjsLib?: {
      GlobalWorkerOptions: { workerSrc: string };
      getDocument: (src: { data: ArrayBuffer }) => {
        promise: Promise<{
          numPages: number;
          getPage: (n: number) => Promise<{
            getViewport: (opts: { scale: number }) => { width: number; height: number };
            render: (opts: {
              canvasContext: CanvasRenderingContext2D;
              viewport: { width: number; height: number };
            }) => { promise: Promise<void> };
          }>;
        }>;
      };
    };
  }
}

async function ensurePdfJsLoaded(): Promise<NonNullable<Window["pdfjsLib"]>> {
  if (window.pdfjsLib) return window.pdfjsLib;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load PDF.js"));
    document.head.appendChild(script);
  });
  const lib = (window as unknown as { pdfjsLib?: NonNullable<Window["pdfjsLib"]> }).pdfjsLib;
  if (!lib) throw new Error("PDF.js unavailable");
  lib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  return lib;
}

export default function PdfScreenshotPage() {
  const [scale, setScale] = React.useState<number>(2);
  const [format, setFormat] = React.useState<"image/png" | "image/jpeg">("image/png");
  const [loading, setLoading] = React.useState(false);
  const [fileName, setFileName] = React.useState<string>("");
  const [pages, setPages] = React.useState<RenderedPage[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setLoading(true);
    setFileName(file.name.replace(/\.pdf$/i, ""));
    setPages([]);
    try {
      const pdfjs = await ensurePdfJsLoaded();
      const buffer = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: buffer }).promise;
      const out: RenderedPage[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        await page.render({ canvasContext: ctx, viewport }).promise;
        out.push({
          pageNumber: i,
          dataUrl: canvas.toDataURL(format, 0.92),
          width: canvas.width,
          height: canvas.height,
        });
      }
      setPages(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to render PDF");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-text">PDF to High-Res Screenshot</h1>
            <p className="mt-1 text-xs text-text/70">
              Upload any PDF to render every page at 1x–3x resolution locally in your browser.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              aria-label="Render scale"
              className="rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-text"
            >
              <option value={1}>1x Standard</option>
              <option value={2}>2x Retina</option>
              <option value={3}>3x Ultra HD</option>
            </select>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as "image/png" | "image/jpeg")}
              aria-label="Image format"
              className="rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-text"
            >
              <option value="image/png">PNG</option>
              <option value="image/jpeg">JPEG</option>
            </select>
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-canvas p-8 text-center transition hover:border-brand">
          <FileUp className="h-7 w-7 text-brand" />
          <span className="mt-2 text-sm font-medium text-text">
            {loading ? "Rendering PDF pages..." : "Click to upload a PDF file"}
          </span>
          <span className="mt-1 text-xs text-text/60">Processed 100% locally in your browser</span>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
          />
        </label>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-xs text-text/75">
            <Loader2 className="h-4 w-4 animate-spin text-brand" />
            <span>Rendering pages...</span>
          </div>
        ) : null}
        {error ? <p className="mt-3 text-xs font-medium text-error">{error}</p> : null}
      </div>

      {pages.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {pages.map((p) => (
            <div key={p.pageNumber} className="rounded-xl border border-border bg-surface p-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-text">
                  <ImageIcon className="h-3.5 w-3.5 text-brand" />
                  Page {p.pageNumber} ({p.width}×{p.height}px)
                </span>
                <a
                  href={p.dataUrl}
                  download={`${fileName || "document"}-page-${p.pageNumber}.${
                    format === "image/png" ? "png" : "jpg"
                  }`}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-medium text-brand-fg"
                >
                  <Download className="h-3 w-3" />
                  Download
                </a>
              </div>
              <img
                src={p.dataUrl}
                alt={`Page ${p.pageNumber}`}
                className="w-full rounded-lg border border-border"
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
