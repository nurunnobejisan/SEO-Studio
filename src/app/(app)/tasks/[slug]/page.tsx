import Link from "next/link";
import { notFound } from "next/navigation";
import manifest from "@/data/sync-manifest.json";

export default async function TaskWorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const modules = Array.isArray(manifest?.modules) ? manifest.modules : [];
  const mod = modules.find((m) => m.repoName === slug);
  if (!mod) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link href="/tasks" className="text-xs text-brand hover:underline">
              ← Back to SEO Studio Tasks
            </Link>
            <h1 className="mt-2 text-xl font-semibold text-text">{mod.title}</h1>
            <p className="mt-1 text-xs text-text/75">{mod.description}</p>
          </div>
          <span className="rounded-md border border-border bg-canvas px-2.5 py-1 font-mono text-xs text-brand">
            {mod.stack}
          </span>
        </div>

        <div className="mt-4 grid gap-3 rounded-xl border border-border bg-canvas p-4 text-xs sm:grid-cols-3">
          <div>
            <div className="text-text/60">Sync Status</div>
            <div className="mt-0.5 font-semibold capitalize text-brand">{mod.status}</div>
          </div>
          <div>
            <div className="text-text/60">Latest Commit</div>
            <div className="mt-0.5 font-mono text-text">{mod.shortSha}</div>
          </div>
          <div>
            <div className="text-text/60">Last Synced</div>
            <div className="mt-0.5 font-mono text-text">
              {mod.lastSyncedAt ? new Date(mod.lastSyncedAt).toLocaleString() : "—"}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={mod.repoUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-brand px-4 py-2 text-xs font-medium text-brand-fg"
          >
            View Source on GitHub ↗
          </a>
          <Link
            href="/"
            className="rounded-lg border border-border bg-canvas px-4 py-2 text-xs font-medium text-text hover:border-brand"
          >
            Run Live URL Audit on /
          </Link>
        </div>
      </div>
    </div>
  );
}
