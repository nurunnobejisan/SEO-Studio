import Link from "next/link";
import fs from "node:fs";
import path from "node:path";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FolderGit2,
  GitCommitHorizontal,
  AlertCircle,
} from "lucide-react";

export const dynamic = "force-dynamic";

export interface SyncedRepo {
  name: string;
  url: string;
  stack: string;
  route: string;
  latestCommitSha: string | null;
  shortSha: string | null;
  latestCommitMessage: string | null;
  lastCommitDate: string | null;
  lastSyncedAt: string | null;
  status: "synced" | "error";
  error?: string;
}

export interface SyncManifest {
  lastSyncedAt: string | null;
  repos: SyncedRepo[];
}

function readManifest(): SyncManifest {
  const manifestPath = path.join(process.cwd(), "src", "data", "sync-manifest.json");
  try {
    const raw = fs.readFileSync(manifestPath, "utf8");
    return JSON.parse(raw) as SyncManifest;
  } catch {
    return { lastSyncedAt: null, repos: [] };
  }
}

export default function TasksHubPage() {
  const manifest = readManifest();

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">SEO Studio Tasks</h1>
          <p className="text-sm text-muted-foreground">
            Unified hub for synced SEO tools and automation modules.
          </p>
        </div>
        {manifest.lastSyncedAt && (
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            <span>Last manifest sync: {new Date(manifest.lastSyncedAt).toUTCString()}</span>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {manifest.repos.map((repo) => {
          const isSynced = repo.status === "synced";
          const commitUrl =
            repo.latestCommitSha ? `${repo.url}/commit/${repo.latestCommitSha}` : repo.url;

          return (
            <div
              key={repo.name}
              className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-sm transition-colors hover:border-primary/40"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="h-5 w-5 text-primary" />
                    <h2 className="font-semibold tracking-tight">{repo.name}</h2>
                  </div>
                  <span className="rounded-md border bg-muted px-2 py-0.5 text-xs font-medium">
                    {repo.stack}
                  </span>
                </div>

                {repo.latestCommitMessage && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {repo.latestCommitMessage}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      isSynced ? "text-primary" : "text-destructive"
                    }`}
                  >
                    {isSynced ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5" />
                    )}
                    {repo.status}
                  </span>

                  {repo.shortSha && (
                    <a
                      href={commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono hover:underline"
                    >
                      <GitCommitHorizontal className="h-3.5 w-3.5" />
                      {repo.shortSha}
                    </a>
                  )}

                  {repo.lastSyncedAt && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {new Date(repo.lastSyncedAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2 pt-3 border-t">
                <Link
                  href={`/tasks/${repo.name}`}
                  className="inline-flex items-center justify-center rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  Open Task
                </Link>
                <a
                  href={repo.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
                >
                  GitHub Repo
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
