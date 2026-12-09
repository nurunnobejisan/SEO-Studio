import Dexie, { type Table } from "dexie";

export interface WorkspaceProject {
  id: string;
  name: string;
  domain: string;
  countryCode: string;
  languageCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectContext {
  id: string;
  projectId: string;
  businessOverview: string;
  currentGoal: string;
  targetCountries: string[];
  targetLanguages: string[];
  primaryDomain: string;
  competitors: string[];
  targetPages: string[];
  lockedPages: string[];
  changeLogs: Array<{ url: string; changedAt: string; summary: string; lockedUntil?: string }>;
  updatedAt: string;
}

export interface SavedKeyword {
  id: string;
  projectId: string;
  keyword: string;
  volume?: number;
  difficulty?: number;
  intent?: string;
  cpc?: number;
  monthlyTrends?: number[];
  tags: string[];
  updatedAt: string;
}

export interface RankTracker {
  id: string;
  projectId: string;
  keyword: string;
  device: "desktop" | "mobile";
  locationCode: number;
  locationName?: string;
  updatedAt: string;
}

export interface RankHistory {
  id: string;
  projectId: string;
  trackerId: string;
  position: number | null;
  checkedAt: string;
  features: string[];
}

export interface LocalGrid {
  id: string;
  projectId: string;
  keyword: string;
  centerLat: number;
  centerLng: number;
  gridSize: number;
  radiusKm: number;
  cells: Array<{ lat: number; lng: number; rank: number | null; businessName?: string; businesses?: Array<{ name: string; rank: number }> }>;
  checkedAt: string;
}

export interface BacklinkSnapshot {
  id: string;
  projectId: string;
  domain: string;
  overview: Record<string, unknown>;
  dofollowOverview?: Record<string, unknown>;
  nofollowOverview?: Record<string, unknown>;
  referringDomains: Array<Record<string, unknown>>;
  anchors?: Array<Record<string, unknown>>;
  brokenLinks: Array<Record<string, unknown>>;
  competitorLinkGap?: Array<Record<string, unknown>>;
  checkedAt: string;
}

export interface AiPrompt {
  id: string;
  projectId: string;
  prompt: string;
  tags: string[];
  createdAt: string;
}

export interface AiVisibilityRun {
  id: string;
  projectId: string;
  promptId?: string;
  prompt: string;
  models: string[];
  results: Array<Record<string, unknown>>;
  brandMentioned: boolean;
  citations: string[];
  dataProvenance?: "measured" | "simulated";
  runAt: string;
}

export interface SiteAudit {
  id: string;
  projectId: string;
  seedUrl: string;
  pages: Array<Record<string, unknown>>;
  issues: Array<Record<string, unknown>>;
  summary?: Record<string, unknown>;
  failedUrls?: Array<{ url: string; error: string }>;
  score: number | null;
  dataProvenance?: "measured" | "simulated";
  createdAt: string;
}

export interface GscSnapshot {
  id: string;
  projectId: string;
  siteUrl: string;
  startDate: string;
  endDate: string;
  dimensions: string[];
  rows: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }>;
  dataProvenance?: "measured" | "simulated";
  checkedAt: string;
}

export interface WorkspaceReport {
  id: string;
  projectId: string;
  title: string;
  type: string;
  htmlContent?: string;
  jsonData: Record<string, unknown>;
  createdAt: string;
}

export class WorkspaceDatabase extends Dexie {
  projects!: Table<WorkspaceProject, string>;
  projectContext!: Table<ProjectContext, string>;
  savedKeywords!: Table<SavedKeyword, string>;
  rankTrackers!: Table<RankTracker, string>;
  rankHistory!: Table<RankHistory, string>;
  localGrids!: Table<LocalGrid, string>;
  backlinkSnapshots!: Table<BacklinkSnapshot, string>;
  aiPrompts!: Table<AiPrompt, string>;
  aiVisibilityRuns!: Table<AiVisibilityRun, string>;
  siteAudits!: Table<SiteAudit, string>;
  gscSnapshots!: Table<GscSnapshot, string>;
  reports!: Table<WorkspaceReport, string>;

  constructor() {
    super("seo-studio-local-workspace");
    this.version(1).stores({
      projects: "id, name, domain, updatedAt",
      projectContext: "id, projectId, updatedAt",
      savedKeywords: "id, projectId, keyword, updatedAt, [projectId+keyword]",
      rankTrackers: "id, projectId, keyword, device, [projectId+keyword+device]",
      rankHistory: "id, projectId, trackerId, checkedAt, [projectId+trackerId]",
      localGrids: "id, projectId, keyword, checkedAt",
      backlinkSnapshots: "id, projectId, domain, checkedAt",
      aiPrompts: "id, projectId, prompt, createdAt",
      aiVisibilityRuns: "id, projectId, promptId, runAt",
      siteAudits: "id, projectId, seedUrl, createdAt",
      gscSnapshots: "id, projectId, siteUrl, checkedAt",
      reports: "id, projectId, type, createdAt",
    });
  }
}

export const workspaceDb = new WorkspaceDatabase();

export const ACTIVE_PROJECT_KEY = "seo_studio_active_project_v1";
const DEFAULT_PROJECT_ID = "project_default";

export function getActiveProjectId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACTIVE_PROJECT_KEY, id);
}

export async function ensureDefaultProject(): Promise<WorkspaceProject> {
  return workspaceDb.transaction("rw", workspaceDb.projects, workspaceDb.projectContext, async () => {
    let projects = await workspaceDb.projects.toArray();
    if (projects.length === 0) {
      const now = new Date().toISOString();
      const project: WorkspaceProject = {
        id: DEFAULT_PROJECT_ID,
        name: "Default",
        domain: "",
        countryCode: "US",
        languageCode: "en",
        createdAt: now,
        updatedAt: now,
      };
      await workspaceDb.projects.put(project);
      await workspaceDb.projectContext.put({
        id: project.id,
        projectId: project.id,
        businessOverview: "",
        currentGoal: "",
        targetCountries: ["US"],
        targetLanguages: ["en"],
        primaryDomain: "",
        competitors: [],
        targetPages: [],
        lockedPages: [],
        changeLogs: [],
        updatedAt: now,
      });
      projects = [project];
    }

    const selectedId = getActiveProjectId();
    const active = projects.find((project) => project.id === selectedId) ?? projects[0]!;
    setActiveProjectId(active.id);
    return active;
  });
}

export async function createProject(input: Partial<WorkspaceProject> & { name: string }): Promise<WorkspaceProject> {
  const now = new Date().toISOString();
  const project: WorkspaceProject = {
    id: crypto.randomUUID(),
    name: input.name.trim() || "Untitled project",
    domain: input.domain?.trim() ?? "",
    countryCode: input.countryCode ?? "US",
    languageCode: input.languageCode ?? "en",
    createdAt: now,
    updatedAt: now,
  };
  await workspaceDb.transaction("rw", workspaceDb.projects, workspaceDb.projectContext, async () => {
    await workspaceDb.projects.add(project);
    await workspaceDb.projectContext.add({
      id: project.id,
      projectId: project.id,
      businessOverview: "",
      currentGoal: "",
      targetCountries: [project.countryCode],
      targetLanguages: [project.languageCode],
      primaryDomain: project.domain,
      competitors: [],
      targetPages: [],
      lockedPages: [],
      changeLogs: [],
      updatedAt: now,
    });
  });
  setActiveProjectId(project.id);
  return project;
}

export async function deleteProject(id: string): Promise<void> {
  await workspaceDb.transaction("rw", workspaceDb.tables, async () => {
    if ((await workspaceDb.projects.count()) <= 1) throw new Error("Keep at least one project in the workspace.");
    await Promise.all(
    workspaceDb.tables
        .filter((table) => table.name !== "projects")
        .map((table) => table.where("projectId").equals(id).delete()),
    );
    await workspaceDb.projects.delete(id);
  });
  if (getActiveProjectId() === id) {
    const next = await workspaceDb.projects.orderBy("updatedAt").last();
    if (next) setActiveProjectId(next.id);
  }
}
