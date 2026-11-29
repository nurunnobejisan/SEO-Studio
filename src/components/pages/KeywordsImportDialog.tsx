"use client";

import * as React from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SelectField,
  SelectItem,
  toast,
} from "@/components/ui/index";
import {
  IMPORT_COLUMNS,
  IMPORT_COLUMN_LABELS,
  MAX_IMPORT_FILE_BYTES,
  detectImportColumns,
  parseImportFile,
  validateImportRows,
  type ImportColumn,
  type ImportColumnMapping,
  type ParsedImportFile,
} from "@/lib/keywords/import";
import type { KeywordRow } from "@/lib/keywords/schemas";

export interface KeywordsImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (rows: KeywordRow[], sourceName: string) => void;
}

const NONE = "__none__";

/** CSV / XLSX / JSON importer with explicit column mapping and per-row errors. */
export function KeywordsImportDialog({ open, onOpenChange, onImported }: KeywordsImportDialogProps) {
  const [parsed, setParsed] = React.useState<ParsedImportFile | null>(null);
  const [mapping, setMapping] = React.useState<ImportColumnMapping>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setParsed(null);
      setMapping({});
      setError(null);
    }
  }, [open]);

  const validation = React.useMemo(
    () => (parsed ? validateImportRows(parsed, mapping, { fileName: parsed.fileName }) : null),
    [parsed, mapping],
  );

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setParsed(null);
    setMapping({});
    try {
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        throw new Error(`File is too large (${(file.size / 1_048_576).toFixed(1)} MB). Limit is 5 MB.`);
      }
      const bytes = await file.arrayBuffer();
      const result = parseImportFile(file.name, bytes);
      setParsed(result);
      setMapping(detectImportColumns(result.headers));
    } catch (err) {
      setError((err as Error).message || "Could not read this file.");
    } finally {
      setBusy(false);
    }
  }

  function handleImport() {
    if (!parsed || !validation || validation.rows.length === 0) return;
    onImported(validation.rows, parsed.fileName);
    toast.success(`Imported ${validation.rows.length} keywords for the active property.`);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!busy ? onOpenChange(next) : undefined)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import keywords</DialogTitle>
          <DialogDescription>
            CSV, XLSX, or JSON export from Semrush, Ahrefs, Google Keyword Planner, or GSC. Rows are stored for the
            active property only.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto px-5 py-4">
          <Input
            label="Export file"
            type="file"
            accept=".csv,.tsv,.txt,.json,.xlsx,.xls"
            disabled={busy}
            onChange={(event) => void handleFile(event.target.files?.[0])}
            helperText="Maximum 5 MB and 5,000 data rows. Blank Volume/KD cells remain unavailable — never zero."
          />

          {error && (
            <p role="alert" className="rounded border border-error/30 bg-error-soft px-3 py-2 text-caption text-error-fg">
              {error}
            </p>
          )}

          {parsed && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="notice">{parsed.fileName}</Badge>
                <Badge>{parsed.rows.length.toLocaleString()} rows read</Badge>
                <Badge variant={validation?.rows.length ? "success" : "warning"}>
                  {validation?.rows.length ?? 0} valid
                </Badge>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {IMPORT_COLUMNS.map((column: ImportColumn) => (
                  <SelectField
                    key={column}
                    label={column === "keyword" ? `${IMPORT_COLUMN_LABELS[column]} (required)` : IMPORT_COLUMN_LABELS[column]}
                    value={mapping[column] === undefined ? NONE : String(mapping[column])}
                    onValueChange={(value) =>
                      setMapping((prev) => {
                        const next = { ...prev };
                        if (value === NONE) delete next[column];
                        else next[column] = Number(value);
                        return next;
                      })
                    }
                  >
                    <SelectItem value={NONE}>None — unavailable</SelectItem>
                    {parsed.headers.map((header, index) => (
                      <SelectItem key={`${header}-${index}`} value={String(index)}>
                        {header || `Column ${index + 1}`}
                      </SelectItem>
                    ))}
                  </SelectField>
                ))}
              </div>

              {validation && validation.errors.length > 0 && (
                <div role="alert" className="rounded border border-warning/30 bg-warning-soft px-3 py-2">
                  <p className="text-caption font-medium text-warning-fg">
                    {validation.errors.length} row issue{validation.errors.length === 1 ? "" : "s"} — invalid rows are not imported:
                  </p>
                  <ul className="mt-1.5 space-y-0.5 text-caption text-warning-fg">
                    {validation.errors.slice(0, 8).map((issue, index) => (
                      <li key={`${issue.row}-${index}`}>
                        Row {issue.row}{issue.keyword ? ` (“${issue.keyword}”)` : ""}: {issue.message}
                      </li>
                    ))}
                    {validation.errors.length > 8 && (
                      <li>…and {validation.errors.length - 8} more.</li>
                    )}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleImport}
            loading={busy}
            disabled={!validation || validation.rows.length === 0}
          >
            Import {validation?.rows.length ?? 0} keywords
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
