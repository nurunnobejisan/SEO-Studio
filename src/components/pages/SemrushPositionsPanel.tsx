"use client";

import * as React from "react";
import { Badge, Button } from "@/components/ui/index";
import { InlineAlert } from "@/components/data/index";
import { SignInRequired } from "@/components/shell/SignInRequired";
import { apiErrorMessage, isAuthErrorCode } from "@/lib/api";
import { downloadBase64WithCountdown } from "@/lib/download-manager";

interface SemrushPositionsConversionPayload {
  filename: string;
  base64: string;
  rowCount: number;
  warnings: string[];
}

export interface SemrushPositionsPanelProps {
  /** Name of the selected property; the output file is named from it. */
  propertyName: string;
  /** Called after a conversion run has been recorded, to refresh run logs. */
  onRunLogged?: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      const separator = dataUrl.indexOf(",");
      resolve(separator === -1 ? "" : dataUrl.slice(separator + 1));
    };
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Upload a raw Semrush Organic Positions export and compile the final client
 * workbook. Conversion runs server-side through the semrush-positions task
 * runner so the recorded run, the warnings and the downloaded file all come
 * from the same execution.
 */
export function SemrushPositionsPanel({ propertyName, onRunLogged }: SemrushPositionsPanelProps) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [authRequired, setAuthRequired] = React.useState(false);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [rowCount, setRowCount] = React.useState<number | null>(null);
  const [result, setResult] = React.useState<SemrushPositionsConversionPayload | null>(null);

  const propertyReady = propertyName.trim().length > 0;
  const expectedFilename = `${propertyName.trim() || "Property"} - Organic Positions.xlsx`;

  async function handleFileChosen(next: File | null) {
    if (!next) return;
    setBusy(true);
    setError(null);
    setAuthRequired(false);
    setWarnings([]);
    setRowCount(null);
    setResult(null);
    try {
      if (!propertyReady) {
        setError("Select a property before converting a Semrush Organic Positions export.");
        return;
      }
      const base64 = await readFileAsBase64(next);
      const res = await fetch("/api/tasks/semrush-positions/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyName: propertyName.trim(), fileName: next.name, base64 }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: unknown;
        code?: string;
        data?: Partial<SemrushPositionsConversionPayload>;
      };
      if (isAuthErrorCode(res.status, json)) {
        setAuthRequired(true);
        return;
      }
      if (!res.ok) {
        setError(apiErrorMessage(json) || "The Semrush Organic Positions file could not be converted.");
        return;
      }
      const data = json.data;
      if (!data?.filename || typeof data.base64 !== "string") {
        setError("The conversion finished without a downloadable file.");
        return;
      }
      setRowCount(typeof data.rowCount === "number" ? data.rowCount : 0);
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setResult({
        filename: data.filename,
        base64: data.base64,
        rowCount: typeof data.rowCount === "number" ? data.rowCount : 0,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      });
      onRunLogged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-testid="semrush-positions-panel"
      className="surface-card space-y-3 p-4"
      aria-label="Semrush Organic Positions export"
    >
      <div className="space-y-1">
        <h2 className="text-heading text-text">Semrush Organic Positions</h2>
        <p className="text-caption text-text-muted">
          Upload a raw Semrush Organic Positions export (.xlsx or .csv) to compile the final client
          file. The output is named from the selected property and keeps Keyword, Position, Search
          Volume, Keyword Difficulty, CPC and URL.
        </p>
      </div>

      <input
        id="semrush-positions-upload"
        className="sr-only"
        type="file"
        accept=".xlsx,.xls,.csv,.tsv"
        disabled={busy}
        onChange={(event) => void handleFileChosen(event.target.files?.[0] ?? null)}
      />

      <label
        htmlFor="semrush-positions-upload"
        className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border bg-surface-2 px-4 py-4 text-center transition-colors hover:border-brand"
      >
        <span className="text-body font-medium text-text">
          {busy ? "Reading export…" : "Drop the Semrush Organic Positions export here"}
        </span>
        <span className="text-caption text-text-muted">
          or click to browse · .xlsx / .xls / .csv / .tsv
        </span>
      </label>

      {authRequired && (
        <SignInRequired description="Sign in as an operator to convert a Semrush Organic Positions export." />
      )}

      {!propertyReady && (
        <InlineAlert
          variant="warning"
          title="Property required"
          description="Pick a property first — the final client file is named from it."
        />
      )}

      {error && !authRequired && <InlineAlert variant="error" title="Export rejected" description={error} />}

      {rowCount !== null && !error && (
        <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success" dot>
              Ready
            </Badge>
            <span className="text-body text-text">{rowCount} rows</span>
          </div>
          {warnings.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-caption text-warning-fg">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          {result && (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                downloadBase64WithCountdown(
                  result.base64,
                  result.filename,
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
              }
            >
              Download {result.filename}
            </Button>
          )}
        </div>
      )}

      {!result && !error && !authRequired && (
        <p className="text-caption text-text-subtle">Final client filename: {expectedFilename}</p>
      )}
    </section>
  );
}
