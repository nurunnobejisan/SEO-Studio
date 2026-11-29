"use client";

import React from "react";
import { apiFetch } from "@/lib/api";
import type { FixOutcomeView } from "@/core/outcomes/fix-chain";

/** Operator-only report. Every number is an estimate from control-adjusted outcomes. */
export function FixOutcomesClient() {
  const [view, setView] = React.useState<FixOutcomeView | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    apiFetch("/api/operator/fix-outcomes")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { report?: FixOutcomeView };
        if (active) setView(body.report ?? null);
      })
      .catch((err: unknown) => {
        if (active) setError(String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-2xl font-semibold">Fix outcomes</h1>
      <p className="mt-2 text-sm text-text-muted">
        Control-adjusted estimates per change kind, provider and adapter. Effects need at least {view?.minSample ?? 20}{" "}
        complete measured changes. Nothing here is traffic-measured impact.
      </p>
      {error ? <p className="mt-4 text-sm text-error">{error}</p> : null}
      {view ? (
        <div className="mt-6 overflow-x-auto rounded border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2 text-xs uppercase tracking-wide">
              <tr>
                <th className="p-3">Change kind</th>
                <th className="p-3">Provider</th>
                <th className="p-3">Adapter</th>
                <th className="p-3">Sample</th>
                <th className="p-3">Estimated effect</th>
                <th className="p-3">GEO citability Δ (est.)</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {view.rows.length === 0 ? (
                <tr>
                  <td className="p-3 text-text-muted" colSpan={7}>No applied fixes recorded yet.</td>
                </tr>
              ) : null}
              {view.rows.map((row) => (
                <tr key={row.key} className="border-t border-border">
                  <td className="p-3">{row.kind}</td>
                  <td className="p-3">{row.provider}</td>
                  <td className="p-3">{row.adapterVersion ?? "free-chain"}</td>
                  <td className="p-3">{row.sampleSize}</td>
                  <td className="p-3">
                    {row.effect
                      ? `median ${row.effect.medianNetClicks >= 0 ? "+" : ""}${row.effect.medianNetClicks} clicks (est.)`
                      : "—"}
                  </td>
                  <td className="p-3 text-text-muted">
                    {row.geoCitabilityDelta
                      ? `${row.geoCitabilityDelta.medianScoreDelta >= 0 ? "+" : ""}${row.geoCitabilityDelta.medianScoreDelta} pts (n=${row.geoCitabilityDelta.sampleSize})`
                      : "—"}
                  </td>
                  <td className="p-3">{row.status.replaceAll("_", " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-3 text-xs text-text-muted">{view.notes.join(" ")}</p>
        </div>
      ) : null}
    </main>
  );
}
