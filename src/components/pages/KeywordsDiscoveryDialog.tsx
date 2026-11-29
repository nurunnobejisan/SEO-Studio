"use client";

import * as React from "react";
import Link from "next/link";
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
  toast,
} from "@/components/ui/index";
import { UNAVAILABLE_METRIC, type KeywordRow } from "@/lib/keywords/schemas";

export interface KeywordsDiscoveryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultUrl: string;
  onDiscovered: (rows: KeywordRow[], sourceName: string) => void;
}

interface DiscoveryResponse {
  candidates?: KeywordRow[];
  pagesCrawled?: number;
  warnings?: string[];
  error?: string | { message?: string };
}

function apiMessage(error: DiscoveryResponse["error"]): string {
  if (typeof error === "string") return error;
  return error?.message ?? "Keyword discovery failed.";
}

/** Operator-only, self-hosted discovery runner. No model and no third-party keyword API. */
export function KeywordsDiscoveryDialog({
  open,
  onOpenChange,
  defaultUrl,
  onDiscovered,
}: KeywordsDiscoveryDialogProps) {
  const [url, setUrl] = React.useState(defaultUrl);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [authRequired, setAuthRequired] = React.useState(false);
  const [candidates, setCandidates] = React.useState<KeywordRow[]>([]);
  const [pagesCrawled, setPagesCrawled] = React.useState(0);

  React.useEffect(() => {
    if (open) {
      setUrl(defaultUrl);
      setError(null);
      setAuthRequired(false);
      setCandidates([]);
      setPagesCrawled(0);
    }
  }, [open, defaultUrl]);

  async function run() {
    setBusy(true);
    setError(null);
    setAuthRequired(false);
    setCandidates([]);
    try {
      const response = await fetch("/api/keywords/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), maxPages: 25 }),
      });
      if (response.status === 401) {
        setAuthRequired(true);
        return;
      }
      const json = (await response.json().catch(() => ({}))) as DiscoveryResponse;
      if (!response.ok) {
        setError(apiMessage(json.error));
        return;
      }
      // Defence in depth: a discovered term never carries measured metrics.
      setCandidates(
        (json.candidates ?? []).map((row) => ({
          ...row,
          volume: null,
          kd: null,
          provenance: "discovered" as const,
          sourceFiles: [url.trim()],
          evidence: row.evidence.length ? row.evidence : [url.trim()],
        })),
      );
      setPagesCrawled(json.pagesCrawled ?? 0);
    } catch (err) {
      setError((err as Error).message || "Keyword discovery failed.");
    } finally {
      setBusy(false);
    }
  }

  function commit() {
    if (candidates.length === 0) return;
    onDiscovered(candidates, url.trim());
    toast.success(`Added ${candidates.length} discovered keywords for the active property.`);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!busy ? onOpenChange(next) : undefined)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Keyword Discovery</DialogTitle>
          <DialogDescription>
            Deterministic TF-IDF / n-gram candidates from the property&apos;s own crawled pages — titles, H1–H3,
            anchor text, JSON-LD names and amenities, and location entities. No third-party API or model is used.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label="Property URL"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                helperText="Crawls at most 25 same-domain pages."
              />
            </div>
            <Button variant="secondary" onClick={() => void run()} loading={busy} disabled={!url.trim()}>
              Run discovery
            </Button>
          </div>

          <p className="text-caption text-text-muted">
            Discovered terms have no measured search volume or difficulty. Both render as “{UNAVAILABLE_METRIC}”.
          </p>

          {authRequired && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-warning/30 bg-warning-soft px-3 py-2">
              <p className="text-caption text-warning-fg">Sign in as an operator to run self-hosted discovery.</p>
              <Button variant="secondary" size="sm" asChild>
                <Link href="/sign-in">Sign in</Link>
              </Button>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded border border-error/30 bg-error-soft px-3 py-2 text-caption text-error-fg">
              {error}
            </p>
          )}

          {candidates.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge variant="notice">{pagesCrawled} pages crawled</Badge>
                <Badge variant="success">{candidates.length} candidates</Badge>
                <Badge>Volume &amp; KD: {UNAVAILABLE_METRIC}</Badge>
              </div>
              <div className="overflow-x-auto rounded border border-border">
                <table className="w-full border-collapse text-left">
                  <thead className="border-b border-border bg-surface-2">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-overline uppercase text-text-muted">Keyword</th>
                      <th scope="col" className="px-3 py-2 text-overline uppercase text-text-muted">Bucket</th>
                      <th scope="col" className="px-3 py-2 text-overline uppercase text-text-muted">Metrics</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {candidates.slice(0, 12).map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2 text-table text-text">{row.keyword}</td>
                        <td className="px-3 py-2 text-caption text-text-muted">{row.bucketName}</td>
                        <td className="px-3 py-2 text-caption text-text-muted">
                          Volume {UNAVAILABLE_METRIC} · KD {UNAVAILABLE_METRIC}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {candidates.length > 12 && (
                <p className="text-caption text-text-muted">Showing the top 12 of {candidates.length} candidates.</p>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Close
          </Button>
          <Button variant="primary" onClick={commit} disabled={candidates.length === 0 || busy}>
            Add {candidates.length} discovered keywords
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
