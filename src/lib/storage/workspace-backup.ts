import { z } from "zod";
import { workspaceDb, type WorkspaceProject } from "./workspace-db";
import { readByokSettings, saveByokSettings, type ByokSettings } from "./key-vault";

const recordArray = z.array(z.record(z.string(), z.unknown()));
const backupSchema = z.object({
  format: z.literal("seo-studio-workspace"),
  version: z.literal(1),
  exportedAt: z.string(),
  activeProjectId: z.string().optional(),
  projects: z.array(z.object({
    id: z.string().min(1), name: z.string().min(1), domain: z.string(), countryCode: z.string(),
    languageCode: z.string(), createdAt: z.string(), updatedAt: z.string(),
  })),
  projectContext: recordArray,
  savedKeywords: recordArray,
  rankTrackers: recordArray,
  rankHistory: recordArray,
  localGrids: recordArray,
  backlinkSnapshots: recordArray,
  aiPrompts: recordArray,
  aiVisibilityRuns: recordArray,
  siteAudits: recordArray,
  gscSnapshots: z.array(z.object({ projectId: z.string(), id: z.string() }).passthrough()),
  reports: recordArray,
  byokSettings: z.object({
    dataForSeoKey: z.string(),
    openRouterKey: z.string(),
    ollamaBaseUrl: z.string(),
    gscClientId: z.string(),
    shareProjectContextWithAi: z.boolean().optional(),
    serpLiveTaskPriceUsd: z.string().optional(),
  }).optional(),
});

export type WorkspaceBackup = z.infer<typeof backupSchema>;
export type WorkspaceTableName = Exclude<keyof WorkspaceBackup, "format" | "version" | "exportedAt" | "activeProjectId" | "byokSettings">;

export async function createWorkspaceBackup(includeKeys = false): Promise<WorkspaceBackup> {
  const projects = await workspaceDb.projects.toArray();
  const backup = {
    format: "seo-studio-workspace",
    version: 1,
    exportedAt: new Date().toISOString(),
    activeProjectId: typeof window === "undefined" ? undefined : window.localStorage.getItem("seo_studio_active_project_v1") ?? undefined,
    projects,
    projectContext: await workspaceDb.projectContext.toArray(),
    savedKeywords: await workspaceDb.savedKeywords.toArray(),
    rankTrackers: await workspaceDb.rankTrackers.toArray(),
    rankHistory: await workspaceDb.rankHistory.toArray(),
    localGrids: await workspaceDb.localGrids.toArray(),
    backlinkSnapshots: await workspaceDb.backlinkSnapshots.toArray(),
    aiPrompts: await workspaceDb.aiPrompts.toArray(),
    aiVisibilityRuns: await workspaceDb.aiVisibilityRuns.toArray(),
    siteAudits: await workspaceDb.siteAudits.toArray(),
    gscSnapshots: await workspaceDb.gscSnapshots.toArray(),
    reports: await workspaceDb.reports.toArray(),
  } as unknown as WorkspaceBackup;
  if (includeKeys) backup.byokSettings = readByokSettings();
  return backup;
}

export async function importWorkspaceBackup(raw: string, options: { importKeys?: boolean } = {}): Promise<number> {
  if (raw.length > 25_000_000) throw new Error("Workspace file is too large to import (25 MB maximum).");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) throw new Error("This file is not a supported SEO Studio workspace backup.");

  const backup = parsed.data;
  const projectIds = new Set(backup.projects.map((project) => project.id));
  if (projectIds.size !== backup.projects.length) throw new Error("The backup contains duplicate project IDs.");
  const dataTables = [
    "projectContext", "savedKeywords", "rankTrackers", "rankHistory", "localGrids",
    "backlinkSnapshots", "aiPrompts", "aiVisibilityRuns", "siteAudits", "gscSnapshots", "reports",
  ] as const;
  for (const name of dataTables) {
    for (const row of backup[name]) {
      if (typeof row.projectId !== "string" || !projectIds.has(row.projectId)) {
        throw new Error(`The backup contains ${name} data without a matching project.`);
      }
    }
  }

  await workspaceDb.transaction("rw", workspaceDb.tables, async () => {
    await Promise.all(workspaceDb.tables.map((table) => table.clear()));
    await workspaceDb.projects.bulkPut(backup.projects as unknown as WorkspaceProject[]);
    for (const name of dataTables) {
      await (workspaceDb[name] as unknown as { bulkPut(rows: unknown[]): Promise<unknown> }).bulkPut(backup[name]);
    }
  });

  const active = projectIds.has(backup.activeProjectId ?? "") ? backup.activeProjectId! : backup.projects[0]?.id;
  if (active && typeof window !== "undefined") window.localStorage.setItem("seo_studio_active_project_v1", active);
  if (options.importKeys && backup.byokSettings) saveByokSettings({ ...readByokSettings(), ...(backup.byokSettings as Partial<ByokSettings>) });
  return backup.projects.length;
}

export async function downloadWorkspaceBackup(includeKeys = false): Promise<void> {
  const backup = await createWorkspaceBackup(includeKeys);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `seo-studio-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}
