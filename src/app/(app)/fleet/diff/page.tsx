"use client";

import * as React from "react";
import { computeFleetDiff, type FleetDiffItem } from "@/core/fleet/diff-engine";
import { loadFleetSnapshots } from "@/core/fleet/snapshot-store";

export default function FleetDiffPage() {
  const [filter, setFilter] = React.useState<"all" | "regressions" | "critical" | "improved">("all");
  const [diffs, setDiffs] = React.useState<FleetDiffItem[]>([]);

  React.useEffect(() => {
    const snaps = loadFleetSnapshots();
    const byDomain = new Map<string, typeof snaps>();
    for (const s of snaps) {
      const list = byDomain.get(s.domain) ?? [];
      list.push(s);
      byDomain.set(s.domain, list);
    }
    const allDiffs: FleetDiffItem[] = [];
    for (const list of byDomain.values()) {
      if (list.length >= 2) {
        allDiffs.push(...computeFleetDiff(list[1], list[0]));
      }
    }
    setDiffs(allDiffs);
  }, []);

  const filtered = diffs.filter((d) => {
    if (filter === "regressions") return d.severity === "critical" || d.severity === "warning";
    if (filter === "critical") return d.severity === "critical";
    if (filter === "improved") return d.severity === "improved";
    return true;
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-text">Fleet Longitudinal Snapshot Diff</h1>
            <p className="mt-1 text-xs text-text/70">
              Compare latest domain snapshots against previous baselines (Measured).
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "regressions", "critical", "improved"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${
                  filter === f ? "bg-brand text-brand-fg" : "border border-border bg-canvas text-text/75"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-border bg-canvas">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-text/70">
              <tr>
                <th className="px-3 py-2">Domain</th>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Severity</th>
                <th className="px-3 py-2">Previous</th>
                <th className="px-3 py-2">Current</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-text/60">
                    Run at least 2 Fleet audits for a domain to view longitudinal diffs.
                  </td>
                </tr>
              ) : (
                filtered.map((d, idx) => (
                  <tr key={`${d.domain}-${d.field}-${idx}`}>
                    <td className="px-3 py-2 font-mono text-text">{d.domain}</td>
                    <td className="px-3 py-2 font-medium text-text">{d.field}</td>
                    <td className="px-3 py-2 capitalize text-brand">{d.severity}</td>
                    <td className="px-3 py-2 text-text/70">{d.previous}</td>
                    <td className="px-3 py-2 text-text">{d.current}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
