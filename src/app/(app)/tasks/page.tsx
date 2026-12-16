import type { Metadata } from "next";
import Link from "next/link";
import manifest from "@/data/sync-manifest.json";

export const metadata: Metadata = {
  title: "SEO Studio Tasks — Unified Hub",
  description:
    "Unified workspace for SEO & GEO Visibility Studio, SchemaCraft AI, Strategy List Automation, and SEO Visibility Report.",
};

const LIVE_URLS: Record<string, string> = {
  "seo-geo-visibility-studio": "https://seo-geo-visibility-studio.vercel.app",
  "schemacraft-ai": "https://schemacraft-ai.vercel.app",
  "strategy-list-automation": "https://strategy-list-automation.vercel.app",
  "seo-visibility-report": "https://seo-visibility-report.vercel.app",
};

export default function SeoStudioTasksPage() {
  const modules = Array.isArray(manifest?.modules) ? manifest.modules : [];
  const updatedAt = manifest?.updatedAt ? new Date(manifest.updatedAt).toLocaleString() : "—";

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold text-text">SEO Studio Tasks</h1>
            <p className="mt-1 text-xs text-text/70">
              Auto-synced from your 4 specialized repositories · Updated{" "}
              <span className="font-mono">{updatedAt}</span>
            </p>
          </div>
          <span className="rounded-full border border-border bg-canvas px-3 py-1 font-mono text-[11px] text-text/75">
            {modules.length} synced modules
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {modules.map((mod) => (
          <div
            key={mod.repoName}
            className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">{mod.title ?? mod.repoName}</h2>
                <span className="rounded-md border border-border bg-canvas px-2 py-0.5 font-mono text-[10px] text-brand">
                  {mod.stack ?? "Module"}
                </span>
              </div>
              <p className="mt-2 text-xs text-text/75">{mod.description ?? ""}</p>
              <div className="mt-3 space-y-1 text-[11px] text-text/65">
                <div>
                  Last synced:{" "}
                  <span className="font-mono">
                    {mod.lastSyncedAt ? new Date(mod.lastSyncedAt).toLocaleString() : "—"}
                  </span>
                </div>
                <div className="truncate">
                  Commit:{" "}
                  <a
                    href={`${mod.repoUrl}/commit/${mod.latestCommitSha}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-brand hover:underline"
                  >
                    {mod.shortSha ?? "—"}
                  </a>{" "}
                  — {mod.latestCommitMessage ?? ""}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
              <a
                href={LIVE_URLS[mod.repoName] ?? mod.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-canvas px-3.5 py-1.5 text-xs font-medium text-text transition hover:border-brand"
              >
                Open Live App ↗
              </a>
              <Link
                href={`/tasks/${mod.repoName}`}
                className="rounded-lg border border-border bg-canvas px-3.5 py-1.5 text-xs font-medium text-text transition hover:border-brand"
              >
                Open Task
              </Link>
              <a
                href={mod.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-canvas px-3.5 py-1.5 text-xs font-medium text-text transition hover:border-brand"
              >
                GitHub Repo ↗
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
