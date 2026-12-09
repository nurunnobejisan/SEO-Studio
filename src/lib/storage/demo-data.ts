import { ensureDefaultProject, workspaceDb } from "./workspace-db";

export async function seedDemoWorkspace(): Promise<void> {
  const project = await ensureDefaultProject();
  const now = new Date().toISOString();
  const older = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const demoTag = ["demo", "simulated"];
  const keywordRows = [
    ["boutique hotel in Dhaka", 2400, 34, "commercial"],
    ["family hotel Dhaka", 880, 27, "commercial"],
    ["best hotels near Gulshan", 1300, 41, "informational"],
    ["Dhaka hotel with pool", 590, 19, "commercial"],
    ["weekend staycation Dhaka", 720, 22, "transactional"],
  ] as const;
  await workspaceDb.transaction("rw", workspaceDb.tables, async () => {
    await workspaceDb.savedKeywords.bulkPut(keywordRows.map(([keyword, volume, difficulty, intent], index) => ({
      id: `demo-keyword-${index + 1}`, projectId: project.id, keyword, volume, difficulty, intent, cpc: 0.42 + index * 0.18,
      monthlyTrends: [42, 45, 48, 54, 62, 59, 70, 75, 80, 74, 68, 82], tags: [...demoTag], updatedAt: now,
    })));
    await workspaceDb.projectContext.put({
      id: project.id, projectId: project.id,
      businessOverview: "DEMO ONLY: A fictional city hotel used to preview charts and tables.",
      currentGoal: "DEMO ONLY: Improve discovery for weekend and family stays.",
      targetCountries: ["BD"], targetLanguages: ["en", "bn"], primaryDomain: "example.com",
      competitors: ["example.org", "example.net"], targetPages: ["https://example.com/stays"],
      lockedPages: ["https://example.com/legal"], changeLogs: [{ url: "https://example.com/stays", changedAt: older, summary: "DEMO ONLY: Sample page title update", lockedUntil: now }], updatedAt: now,
    });
    await workspaceDb.rankTrackers.put({ id: "demo-rank-1", projectId: project.id, keyword: "boutique hotel in Dhaka", device: "desktop", locationCode: 2840, updatedAt: now });
    await workspaceDb.rankHistory.bulkPut([
      { id: "demo-rank-history-1", projectId: project.id, trackerId: "demo-rank-1", position: 8, checkedAt: older, features: ["local_pack"] },
      { id: "demo-rank-history-2", projectId: project.id, trackerId: "demo-rank-1", position: 6, checkedAt: now, features: ["local_pack", "people_also_ask"] },
    ]);
    await workspaceDb.localGrids.put({ id: "demo-grid-1", projectId: project.id, keyword: "hotel near Gulshan", centerLat: 23.7925, centerLng: 90.4078, gridSize: 3, radiusKm: 2, cells: Array.from({ length: 9 }, (_, index) => ({ lat: 23.78 + (index % 3) * 0.01, lng: 90.4 + Math.floor(index / 3) * 0.01, rank: (index % 5) + 1, businessName: "DEMO ONLY · Example Hotel" })), checkedAt: now });
    await workspaceDb.backlinkSnapshots.put({ id: "demo-backlinks-1", projectId: project.id, domain: "example.com", overview: { totalBacklinks: 128, referringDomains: 42, provenance: "simulated" }, referringDomains: [{ domain: "travel.example", dofollow: true, spamScore: 2 }, { domain: "city.example", dofollow: false, spamScore: 4 }], brokenLinks: [], checkedAt: now });
    await workspaceDb.aiPrompts.bulkPut([
      { id: "demo-prompt-1", projectId: project.id, prompt: "Which boutique hotels are convenient for a Dhaka city break?", tags: [...demoTag], createdAt: older },
      { id: "demo-prompt-2", projectId: project.id, prompt: "What should families look for when booking a Dhaka hotel?", tags: [...demoTag], createdAt: now },
    ]);
    await workspaceDb.aiVisibilityRuns.put({ id: "demo-ai-run-1", projectId: project.id, promptId: "demo-prompt-1", prompt: "DEMO ONLY: Which boutique hotels are convenient for a Dhaka city break?", models: ["demo-model"], results: [{ text: "Synthetic demo response. No model was queried.", provenance: "simulated" }], brandMentioned: false, citations: [], dataProvenance: "simulated", runAt: now });
    await workspaceDb.siteAudits.put({ id: "demo-audit-1", projectId: project.id, seedUrl: "https://example.com", pages: [{ url: "https://example.com", status: 200, provenance: "simulated" }], issues: [{ title: "DEMO ONLY: Add a descriptive title", severity: "warning" }], score: 72, dataProvenance: "simulated", createdAt: now });
    await workspaceDb.gscSnapshots.put({ id: "demo-gsc-1", projectId: project.id, siteUrl: "sc-domain:example.com", startDate: getDate(28), endDate: getDate(3), dimensions: ["query"], rows: [{ keys: ["boutique hotel in Dhaka"], clicks: 84, impressions: 1820, ctr: 0.046, position: 8.2 }, { keys: ["family hotel Dhaka"], clicks: 29, impressions: 650, ctr: 0.044, position: 11.4 }], dataProvenance: "simulated", checkedAt: now });
    await workspaceDb.reports.put({ id: "demo-report-1", projectId: project.id, title: "DEMO ONLY · Example SEO report", type: "workspace-summary", jsonData: { provenance: "simulated", note: "No provider was queried; sample values are fictional." }, createdAt: now });
  });
}

function getDate(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}
