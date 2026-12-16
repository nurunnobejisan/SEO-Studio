import Link from "next/link";
import { notFound } from "next/navigation";
import fs from "node:fs";
import path from "node:path";
import {
  ArrowLeft,
  ArrowUpRight,
  FileCode2,
  GitCommitHorizontal,
  Terminal,
} from "lucide-react";
import type { SyncManifest, SyncedRepo } from "../page";

export const dynamic = "force-dynamic";

function getRepoFromManifest(slug: string): SyncedRepo | null {
  const manifestPath = path.join(process.cwd(), "src", "data", "sync-manifest.json");
  try {
    const raw = fs.readFileSync(manifestPath, "utf8");
    const manifest = JSON.parse(raw) as SyncManifest;
    return manifest.repos.find((r) => r.name === slug) ?? null;
  } catch {
    return null;
  }
}

function listModuleFiles(slug: string): string[] {
  const moduleDir = path.join(process.cwd(), "synced-modules", slug);
  if (!fs.existsSync(moduleDir)) return [];
  try {
    return fs
      .readdirSync(moduleDir, { withFileTypes: true })
      .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export default function TaskDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const repo = getRepoFromManifest(params.slug);
  if (!repo) {
    notFound();
  }

  const files = listModuleFiles(repo.name);
  const isNextModule = repo.name === "seo-geo-visibility-studio";
  const commitUrl = repo.latestCommitSha
    ? `${repo.url}/commit/${repo.latestCommitSha}`
    : repo.url;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/tasks"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to SEO Studio Tasks
        </Link>
        <a
          href={repo.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          GitHub Repo
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{repo.name}</h1>
            <p className="text-sm text-muted-foreground">
              {repo.latestCommitMessage || "Synced module workspace"}
            </p>
          </div>
          <span className="rounded-md border bg-muted px-2.5 py-1 text-xs font-medium">
            {repo.stack}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground border-t pt-4">
          <span>
            Status: <strong className="text-foreground">{repo.status}</strong>
          </span>
          {repo.shortSha && (
            <a
              href={commitUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono hover:underline"
            >
              <GitCommitHorizontal className="h-3.5 w-3.5" />
              {repo.shortSha}
            </a>
          )}
          {repo.lastSyncedAt && (
            <span>Synced: {new Date(repo.lastSyncedAt).toUTCString()}</span>
          )}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-medium">
            <FileCode2 className="h-4 w-4 text-primary" />
            <h2>Synced Files (`synced-modules/{repo.name}`)</h2>
          </div>
          {files.length > 0 ? (
            <ul className="max-h-72 overflow-y-auto space-y-1 text-xs font-mono text-muted-foreground">
              {files.map((file) => (
                <li key={file} className="rounded px-2 py-1 hover:bg-muted/60">
                  {file}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              No synced files found. Run <code className="font-mono">npm run sync:tasks</code>.
            </p>
          )}
        </div>

        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-medium">
            <Terminal className="h-4 w-4 text-primary" />
            <h2>{isNextModule ? "Next.js Module Workspace" : "Python / Serverless Runner"}</h2>
          </div>
          {isNextModule ? (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                This Next.js module is synced into{" "}
                <code className="font-mono text-xs">synced-modules/{repo.name}</code>.
              </p>
              <div className="rounded-md bg-muted p-3 font-mono text-xs text-foreground">
                cd synced-modules/{repo.name} &amp;&amp; npm install &amp;&amp; npm run dev
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                This {repo.stack} module is synced into{" "}
                <code className="font-mono text-xs">synced-modules/{repo.name}</code>.
              </p>
              <div className="rounded-md bg-muted p-3 font-mono text-xs text-foreground">
                cd synced-modules/{repo.name} &amp;&amp; pip install -r requirements.txt
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
