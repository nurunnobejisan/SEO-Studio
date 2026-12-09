#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { config as loadDotEnv } from "dotenv";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const moduleDir = dirname(fileURLToPath(import.meta.url));
loadDotEnv();
loadDotEnv({ path: resolve(moduleDir, "../.env") });
loadDotEnv({ path: resolve(moduleDir, "../../../.env") });

interface LocalKeyword {
  keyword: string;
  volume?: number;
  difficulty?: number;
  intent?: string;
  cpc?: number;
  monthlyTrends?: number[];
  tags: string[];
  updatedAt: string;
}

interface LocalProject {
  id: string;
  name: string;
  domain: string;
  countryCode: string;
  languageCode: string;
  context: {
    businessOverview: string;
    currentGoal: string;
    competitors: string[];
    targetPages: string[];
    lockedPages: string[];
    changeLogs: Array<{ url: string; changedAt: string; summary: string; lockedUntil?: string }>;
  };
  keywords: LocalKeyword[];
  updatedAt: string;
}

interface LocalState { version: 1; projects: LocalProject[] }

const statePath = process.env.SEO_STUDIO_MCP_STATE
  ? resolve(process.env.SEO_STUDIO_MCP_STATE.replace(/^~(?=\/|$)/, homedir()))
  : resolve(moduleDir, "../../../.seo-studio/local-mcp.json");
const allowedDataForSeoEndpoints = new Set([
  "keywords_data/google_ads/search_volume/live",
  "dataforseo_labs/google/keyword_suggestions/live",
  "dataforseo_labs/google/bulk_keyword_difficulty/live",
  "dataforseo_labs/google/search_intent/live",
  "dataforseo_labs/google/ranked_keywords/live",
  "serp/google/organic/live/advanced",
  "backlinks/summary/live",
  "backlinks/referring_domains/live",
]);

function newProject(name = "Default"): LocalProject {
  return {
    id: randomUUID(), name, domain: "", countryCode: "US", languageCode: "en",
    context: { businessOverview: "", currentGoal: "", competitors: [], targetPages: [], lockedPages: [], changeLogs: [] },
    keywords: [], updatedAt: new Date().toISOString(),
  };
}

async function readState(): Promise<LocalState> {
  try {
    const parsed = JSON.parse(await readFile(statePath, "utf8")) as LocalState;
    if (parsed.version === 1 && Array.isArray(parsed.projects) && parsed.projects.length) return parsed;
  } catch { /* first run or invalid state */ }
  const state: LocalState = { version: 1, projects: [newProject()] };
  await writeState(state);
  return state;
}

async function writeState(state: LocalState): Promise<void> {
  await mkdir(dirname(statePath), { recursive: true });
  const temporary = `${statePath}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
  await rename(temporary, statePath);
}

function getProject(state: LocalState, id: string): LocalProject {
  const project = state.projects.find((item) => item.id === id);
  if (!project) throw new Error(`Project not found: ${id}`);
  return project;
}

function providerCredential(): string {
  const raw = process.env.DATAFORSEO_API_KEY?.trim();
  if (!raw) throw new Error("Set DATAFORSEO_API_KEY in the local .env file first.");
  if (raw.includes(":")) return Buffer.from(raw).toString("base64");
  if (Buffer.from(raw, "base64").toString("utf8").includes(":")) return raw;
  throw new Error("DATAFORSEO_API_KEY must be login:password or its Base64 encoding.");
}

async function dataForSeo(endpoint: string, payload: Array<Record<string, unknown>>): Promise<unknown> {
  if (!allowedDataForSeoEndpoints.has(endpoint)) throw new Error("That DataForSEO operation is not enabled in the local MCP server.");
  const response = await fetch(`https://api.dataforseo.com/v3/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Basic ${providerCredential()}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`DataForSEO returned HTTP ${response.status}.`);
  return body;
}

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function records(value: unknown): Array<Record<string, unknown>> {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
  const object = value as Record<string, unknown>;
  for (const key of ["items", "rows", "organic", "results"]) if (Array.isArray(object[key])) return records(object[key]);
  for (const key of ["tasks", "result"]) if (Array.isArray(object[key])) for (const item of object[key] as unknown[]) { const rows = records(item); if (rows.length) return rows; }
  return [];
}

const server = new McpServer({ name: "seo-studio-local", version: "0.1.0" });

server.tool("list_projects", "List projects in the local MCP workspace file.", {}, async () => {
  const state = await readState();
  return textResult(state.projects.map(({ id, name, domain, countryCode, languageCode }) => ({ id, name, domain, countryCode, languageCode })));
});

server.tool("get_project_context", "Read business context, target pages, page locks, and change log for a local project.", { projectId: z.string() }, async ({ projectId }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  return textResult({ project: { id: project.id, name: project.name, domain: project.domain }, context: project.context });
});

server.tool("update_project_context", "Update project context in the private local MCP state file.", {
  projectId: z.string(),
  businessOverview: z.string().optional(),
  currentGoal: z.string().optional(),
  domain: z.string().optional(),
  competitors: z.array(z.string()).optional(),
  targetPages: z.array(z.string()).optional(),
  lockedPages: z.array(z.string()).optional(),
}, async ({ projectId, ...patch }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  const { domain, ...contextPatch } = patch;
  project.context = {
    businessOverview: contextPatch.businessOverview ?? project.context.businessOverview,
    currentGoal: contextPatch.currentGoal ?? project.context.currentGoal,
    competitors: contextPatch.competitors ?? project.context.competitors,
    targetPages: contextPatch.targetPages ?? project.context.targetPages,
    lockedPages: contextPatch.lockedPages ?? project.context.lockedPages,
    changeLogs: project.context.changeLogs,
  };
  if (domain !== undefined) project.domain = domain;
  project.updatedAt = new Date().toISOString();
  await writeState(state);
  return textResult({ saved: true, projectId });
});

server.tool("save_keywords", "Save keyword strings in the selected local MCP project.", {
  projectId: z.string(), keywords: z.array(z.string().trim().min(1)).min(1).max(700), tags: z.array(z.string()).default([]),
}, async ({ projectId, keywords, tags }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  const now = new Date().toISOString();
  for (const keyword of keywords) {
    const existing = project.keywords.find((row) => row.keyword.toLowerCase() === keyword.toLowerCase());
    if (existing) { existing.tags = [...new Set([...existing.tags, ...tags])]; existing.updatedAt = now; }
    else project.keywords.push({ keyword, tags, updatedAt: now });
  }
  project.updatedAt = now;
  await writeState(state);
  return textResult({ saved: keywords.length, projectId });
});

server.tool("research_keywords", "Discover keyword suggestions with the local DATAFORSEO_API_KEY and save results in the chosen project.", {
  projectId: z.string(), seed: z.string().min(1), locationCode: z.number().int().default(2840), languageCode: z.string().default("en"),
}, async ({ projectId, seed, locationCode, languageCode }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  const data = await dataForSeo("dataforseo_labs/google/keyword_suggestions/live", [{ keyword: seed, location_code: locationCode, language_code: languageCode, include_seed_keyword: true }]);
  const items = records(data);
  for (const item of items) {
    const info = item.keyword_info && typeof item.keyword_info === "object" ? item.keyword_info as Record<string, unknown> : {};
    const properties = item.keyword_properties && typeof item.keyword_properties === "object" ? item.keyword_properties as Record<string, unknown> : {};
    const intentInfo = item.search_intent_info && typeof item.search_intent_info === "object" ? item.search_intent_info as Record<string, unknown> : {};
    const monthlyTrends = Array.isArray(info.monthly_searches) ? info.monthly_searches.map((month) => Number((month as Record<string, unknown>).search_volume ?? 0)) : undefined;
    const keyword = String(item.keyword ?? "").trim();
    if (!keyword) continue;
    const old = project.keywords.find((row) => row.keyword.toLowerCase() === keyword.toLowerCase());
    const row: LocalKeyword = { keyword, volume: Number(info.search_volume) || undefined, difficulty: Number(properties.keyword_difficulty) || undefined, cpc: Number(info.cpc) || undefined, intent: typeof intentInfo.main_intent === "string" ? intentInfo.main_intent : undefined, monthlyTrends, tags: old?.tags ?? [], updatedAt: new Date().toISOString() };
    if (old) Object.assign(old, row); else project.keywords.push(row);
  }
  project.updatedAt = new Date().toISOString();
  await writeState(state);
  return textResult({ suggestions: items, savedToLocalProject: true });
});

server.tool("get_keyword_metrics", "Refresh volume and CPC for up to 700 keywords using the local DataForSEO key.", {
  projectId: z.string(), keywords: z.array(z.string().trim().min(1)).max(700).optional(), locationCode: z.number().int().default(2840), languageCode: z.string().default("en"),
}, async ({ projectId, keywords, locationCode, languageCode }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  const batch = (keywords?.length ? keywords : project.keywords.map((row) => row.keyword)).slice(0, 700);
  if (!batch.length) throw new Error("The project has no keywords to refresh.");
  const [volumeData, difficultyData, intentData] = await Promise.all([
    dataForSeo("keywords_data/google_ads/search_volume/live", [{ keywords: batch, location_code: locationCode, language_code: languageCode }]),
    dataForSeo("dataforseo_labs/google/bulk_keyword_difficulty/live", [{ keywords: batch, location_code: locationCode, language_code: languageCode }]),
    dataForSeo("dataforseo_labs/google/search_intent/live", [{ keywords: batch, location_code: locationCode, language_code: languageCode }]),
  ]);
  const rows = records(volumeData);
  const difficulties = new Map(records(difficultyData).map((row) => [String(row.keyword ?? "").toLowerCase(), Number(row.keyword_difficulty)]));
  const intents = new Map(records(intentData).map((row) => {
    const intent = row.keyword_intent && typeof row.keyword_intent === "object" ? row.keyword_intent as Record<string, unknown> : {};
    return [String(row.keyword ?? "").toLowerCase(), String(intent.label ?? "")];
  }));
  for (const item of rows) {
    const keyword = String(item.keyword ?? "").toLowerCase();
    const existing = project.keywords.find((row) => row.keyword.toLowerCase() === keyword);
    if (existing) Object.assign(existing, { volume: Number(item.search_volume) || existing.volume, difficulty: difficulties.get(keyword) || existing.difficulty, intent: intents.get(keyword) || existing.intent, cpc: Number(item.cpc) || existing.cpc, monthlyTrends: Array.isArray(item.monthly_searches) ? item.monthly_searches.map((month) => Number((month as Record<string, unknown>).search_volume ?? 0)) : existing.monthlyTrends, updatedAt: new Date().toISOString() });
  }
  await writeState(state);
  return textResult({ volumeRows: rows, difficultyRows: records(difficultyData), intentRows: records(intentData), batches: 3 });
});

server.tool("get_serp_results", "Fetch live organic SERP results for a keyword using DataForSEO.", {
  keyword: z.string().min(1), locationCode: z.number().int().default(2840), languageCode: z.string().default("en"), device: z.enum(["desktop", "mobile"]).default("desktop"),
}, async ({ keyword, locationCode, languageCode, device }) => textResult(await dataForSeo("serp/google/organic/live/advanced", [{ keyword, location_code: locationCode, language_code: languageCode, device, os: device === "mobile" ? "android" : "windows", depth: 10 }])));

server.tool("get_ranked_keywords", "List ranked keywords for a domain with DataForSEO.", { domain: z.string().min(1), locationCode: z.number().int().default(2840), languageCode: z.string().default("en") }, async ({ domain, locationCode, languageCode }) => textResult(await dataForSeo("dataforseo_labs/google/ranked_keywords/live", [{ target: domain, location_code: locationCode, language_code: languageCode, limit: 100 }])));

server.tool("get_backlinks_overview", "Fetch backlink totals and referring domains for a domain.", { domain: z.string().min(1) }, async ({ domain }) => {
  const [overview, referringDomains] = await Promise.all([
    dataForSeo("backlinks/summary/live", [{ target: domain }]),
    dataForSeo("backlinks/referring_domains/live", [{ target: domain, limit: 100 }]),
  ]);
  return textResult({ overview, referringDomains });
});

server.tool("run_site_audit", "Run SEO-Studio’s local audit route. The local server must be running on localhost.", { url: z.string().url() }, async ({ url }) => {
  const base = new URL(process.env.SEO_STUDIO_API_BASE ?? "http://localhost:3000");
  if (!["localhost", "127.0.0.1", "::1"].includes(base.hostname.replace(/^\[|\]$/g, ""))) throw new Error("SEO_STUDIO_API_BASE must point to localhost for this MCP tool.");
  const response = await fetch(new URL("/api/full-audit", base), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetUrl: url, maxPages: 25, includeGsc: false, includeGeo: false }), cache: "no-store" });
  const result: unknown = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Local audit returned HTTP ${response.status}.`);
  return textResult(result);
});

server.tool("check_ai_visibility", "Compare one prompt using OpenRouter. Stored project context is included only when the user explicitly enables it for this call.", {
  prompt: z.string().min(1).max(800), models: z.array(z.string().min(1)).min(1).max(5).default(["openai/gpt-4o-mini"]),
  projectId: z.string().optional(), includeProjectContext: z.boolean().default(false),
}, async ({ prompt, models, projectId, includeProjectContext }) => {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new Error("Set OPENROUTER_API_KEY in the local .env file first.");
  let providerPrompt = prompt;
  if (includeProjectContext) {
    if (!projectId) throw new Error("Choose a project before including its context.");
    const project = getProject(await readState(), projectId);
    const recentChanges = project.context.changeLogs.filter((item) => Date.now() - Date.parse(item.changedAt) <= 45 * 24 * 60 * 60 * 1000);
    const context = {
      projectName: project.name,
      primaryDomain: project.domain,
      businessOverview: project.context.businessOverview,
      currentGoal: project.context.currentGoal,
      competitors: project.context.competitors,
      priorityPages: project.context.targetPages,
      lockedPages: project.context.lockedPages,
      recentChanges,
    };
    providerPrompt = `${prompt}\n\nActive SEO-Studio project context (explicitly enabled for this call):\n${JSON.stringify(context, null, 2)}`;
  }
  const results = await Promise.all(models.map(async (model) => {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, messages: [{ role: "user", content: providerPrompt }], max_tokens: 350 }), signal: AbortSignal.timeout(60_000) });
    const body = await response.json() as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message || `OpenRouter returned HTTP ${response.status}.`);
    return { model, text: body.choices?.[0]?.message?.content ?? "" };
  }));
  return textResult({ results });
});

server.tool("generate_seo_report", "Create a JSON summary from local MCP project context and saved keyword data.", { projectId: z.string() }, async ({ projectId }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  return textResult({ title: `${project.name} SEO workspace summary`, generatedAt: new Date().toISOString(), project: { name: project.name, domain: project.domain, context: project.context }, keywordCount: project.keywords.length, keywords: project.keywords, provenance: "Only locally stored project data is included. Missing provider sources are unavailable." });
});

const transport = new StdioServerTransport();
await server.connect(transport);
