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

function localApiBase(): URL {
  const base = new URL(process.env.SEO_STUDIO_API_BASE ?? "http://localhost:3000");
  if (!["localhost", "127.0.0.1", "::1"].includes(base.hostname.replace(/^\[|\]$/g, ""))) throw new Error("SEO_STUDIO_API_BASE must point to localhost for this MCP tool.");
  return base;
}

async function localApiPost(path: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(new URL(path, localApiBase()), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const result: unknown = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Local API ${path} returned HTTP ${response.status}.`);
  return result;
}

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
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

server.tool("research_keywords", "Discover keyword candidates by crawling a domain with SEO-Studio\u2019s built-in discovery (no API key) and save them in the chosen project.", {
  projectId: z.string(), url: z.string().min(1).optional(), seed: z.string().min(1).optional(),
}, async ({ projectId, url, seed }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  const target = url || project.domain;
  if (!target) throw new Error("Provide a url to analyze or set the project domain first.");
  const targetUrl = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  const data = await localApiPost("/api/keywords/discover", { url: targetUrl, maxPages: 5 }) as { candidates?: Array<{ keyword?: string; intent?: string | null; score?: number | null }>; pagesCrawled?: number };
  let items = data.candidates ?? [];
  if (seed) {
    const terms = seed.toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = items.filter((candidate) => candidate.keyword && terms.some((term) => candidate.keyword!.toLowerCase().includes(term)));
    if (filtered.length) items = filtered;
  }
  const now = new Date().toISOString();
  for (const item of items) {
    const keyword = String(item.keyword ?? "").trim();
    if (!keyword) continue;
    const old = project.keywords.find((row) => row.keyword.toLowerCase() === keyword.toLowerCase());
    if (old) { old.intent = item.intent ?? old.intent; old.tags = [...new Set([...old.tags, "native-discovery"])]; old.updatedAt = now; }
    else project.keywords.push({ keyword, intent: item.intent ?? undefined, tags: ["native-discovery"], updatedAt: now });
  }
  project.updatedAt = now;
  await writeState(state);
  return textResult({ candidates: items, pagesCrawled: data.pagesCrawled ?? 0, savedToLocalProject: true, provenance: "measured-on-page (native discovery; no volume estimates)" });
});

server.tool("analyze_domain", "Analyze a domain homepage with SEO-Studio\u2019s native on-page engine (metadata, headings, links, entities, schema). No API key; the local SEO-Studio server must be running on localhost.", { domain: z.string().min(1) }, async ({ domain }) => {
  const url = /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
  return textResult(await localApiPost("/api/native-analyze", { url }));
});

server.tool("get_link_graph", "Map internal/external links found on a domain homepage with the native crawler. External backlink indexes require a provider and are not used.", { domain: z.string().min(1) }, async ({ domain }) => {
  const url = /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
  return textResult(await localApiPost("/api/native-analyze", { url }));
});

server.tool("run_site_audit", "Run SEO-Studio\u2019s local audit route. The local server must be running on localhost.", { url: z.string().url() }, async ({ url }) => {
  return textResult(await localApiPost("/api/full-audit", { targetUrl: url, maxPages: 25, includeGsc: false, includeGeo: false }));
});

server.tool("analyze_prompt_coverage", "Score how well a live page covers a customer prompt using deterministic on-page evidence analysis (no LLM, no API key). The local SEO-Studio server must be running on localhost.", {
  prompt: z.string().min(1).max(800), url: z.string().min(1).optional(), projectId: z.string().optional(),
}, async ({ prompt, url, projectId }) => {
  const state = await readState();
  const project = projectId ? getProject(state, projectId) : undefined;
  const target = url || project?.domain;
  if (!target) throw new Error("Provide a url to analyze or choose a project with a domain.");
  const targetUrl = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  return textResult(await localApiPost("/api/native-analyze", {
    url: targetUrl, prompt,
    domain: project?.domain || undefined,
    brandName: project && project.name.toLowerCase() !== "default" ? project.name : undefined,
  }));
});

server.tool("generate_seo_report", "Create a JSON summary from local MCP project context and saved keyword data.", { projectId: z.string() }, async ({ projectId }) => {
  const state = await readState();
  const project = getProject(state, projectId);
  return textResult({ title: `${project.name} SEO workspace summary`, generatedAt: new Date().toISOString(), project: { name: project.name, domain: project.domain, context: project.context }, keywordCount: project.keywords.length, keywords: project.keywords, provenance: "All data comes from local projects and native engines \u2014 no API keys required." });
});

const transport = new StdioServerTransport();
await server.connect(transport);
