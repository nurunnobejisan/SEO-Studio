"use client";

import Link from "next/link";

export function ModuleHandoffBar({ url, cms = "auto" }: { url: string; cms?: string }) {
  if (!url) return null;
  const qs = `url=${encodeURIComponent(url)}&cms=${encodeURIComponent(cms)}`;
  const links = [
    { href: `/tasks/schemacraft-ai?${qs}`, label: "Open in SchemaCraft AI" },
    { href: `/tasks/strategy-list-automation?${qs}`, label: "Open in Strategy List" },
    { href: `/tasks/seo-geo-visibility-studio?${qs}`, label: "Open in GEO Visibility Studio" },
    { href: `/tasks/seo-visibility-report?${qs}`, label: "Open in Visibility Report" },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
      <span className="font-semibold text-text/80">Module Handoff:</span>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="rounded-lg border border-border bg-canvas px-2.5 py-1 font-medium text-brand transition hover:border-brand"
        >
          {l.label} →
        </Link>
      ))}
    </div>
  );
}
