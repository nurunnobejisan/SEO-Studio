"use client";

import * as React from "react";
import { decodeSharePayload, type SharePayload } from "@/core/share/codec";

export default function SharePortalPage() {
  const [payload, setPayload] = React.useState<SharePayload | null>(null);

  React.useEffect(() => {
    const hash = window.location.hash;
    const match = hash.match(/v1=([^&]+)/);
    if (match?.[1]) {
      setPayload(decodeSharePayload(match[1]));
    }
  }, []);

  if (!payload) {
    return (
      <div className="mx-auto max-w-3xl py-12 text-center text-sm text-text/70">
        No audit payload found in URL hash. Generate a share link from the SEO-Studio dashboard.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-8">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="text-xs font-semibold uppercase tracking-wide text-brand">
          {payload.agencyName || "SEO & GEO Studio"} · Client Report
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-text">{payload.domain}</h1>
        <div className="mt-1 text-xs text-text/70">{payload.url}</div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-canvas p-4">
            <div className="text-xs text-text/60">SEO Score (Measured)</div>
            <div className="mt-1 text-2xl font-semibold text-text">{payload.seoScore}/100</div>
          </div>
          <div className="rounded-lg border border-border bg-canvas p-4">
            <div className="text-xs text-text/60">GEO Score (Measured)</div>
            <div className="mt-1 text-2xl font-semibold text-text">{payload.geoScore}/100</div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface p-6">
        <h2 className="text-sm font-semibold text-text">Priority Findings</h2>
        <div className="mt-3 space-y-2 text-xs">
          {payload.findings.map((f, idx) => (
            <div key={idx} className="rounded-lg border border-border bg-canvas p-3">
              <div className="font-semibold text-text">
                [{f.severity.toUpperCase()}] {f.title}
              </div>
              <div className="mt-1 text-text/75">{f.fix}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
