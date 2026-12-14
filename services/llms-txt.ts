import { isBlockedSsrfUrl } from "./site-crawler";

export const AI_CRAWLER_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "Google-Extended",
  "PerplexityBot",
  "Applebot-Extended",
] as const;

export type AiCrawlerAgent = (typeof AI_CRAWLER_AGENTS)[number];

export interface AiCrawlerDirective {
  agent: AiCrawlerAgent;
  status: "allowed" | "disallowed" | "unspecified";
  provenance: "measured" | "unavailable";
}

export interface LlmsTxtAuditResult {
  origin: string;
  llmsTxtPresent: boolean;
  llmsFullTxtPresent: boolean;
  llmsTxtBytes: number;
  aiCrawlers: AiCrawlerDirective[];
  provenance: "measured" | "unavailable";
}

export function parseAiCrawlerDirectives(robotsTxt: string): AiCrawlerDirective[] {
  const rules = new Map<string, string[]>();
  let currentAgents: string[] = [];

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(":");
    const key = keyRaw.trim().toLowerCase();
    const val = rest.join(":").trim();

    if (key === "user-agent") {
      currentAgents = [val.toLowerCase()];
    } else if (key === "disallow") {
      for (const agent of currentAgents) {
        const list = rules.get(agent) ?? [];
        list.push(val);
        rules.set(agent, list);
      }
    }
  }

  return AI_CRAWLER_AGENTS.map((agent) => {
    const specific = rules.get(agent.toLowerCase());
    const wildcard = rules.get("*");
    const disallows = specific ?? wildcard;
    if (!disallows) {
      return { agent, status: "unspecified", provenance: "measured" };
    }
    const blockedAll = disallows.some((d) => d === "/");
    return {
      agent,
      status: blockedAll ? "disallowed" : "allowed",
      provenance: "measured",
    };
  });
}

export async function inspectLlmsTxtAndRobots(targetUrl: string): Promise<LlmsTxtAuditResult> {
  if (isBlockedSsrfUrl(targetUrl)) {
    throw new Error("SSRF_BLOCKED: Invalid target URL");
  }
  const origin = new URL(targetUrl).origin;

  let llmsTxtPresent = false;
  let llmsTxtBytes = 0;
  let llmsFullTxtPresent = false;
  let aiCrawlers: AiCrawlerDirective[] = AI_CRAWLER_AGENTS.map((agent) => ({
    agent,
    status: "unspecified",
    provenance: "unavailable",
  }));

  try {
    const [llmsRes, llmsFullRes, robotsRes] = await Promise.all([
      fetch(`${origin}/llms.txt`, { signal: AbortSignal.timeout(4000) }).catch(() => null),
      fetch(`${origin}/llms-full.txt`, { signal: AbortSignal.timeout(4000) }).catch(() => null),
      fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(4000) }).catch(() => null),
    ]);

    if (llmsRes && llmsRes.ok) {
      const text = await llmsRes.text();
      llmsTxtPresent = text.trim().length > 0;
      llmsTxtBytes = Buffer.byteLength(text, "utf8");
    }
    if (llmsFullRes && llmsFullRes.ok) {
      const text = await llmsFullRes.text();
      llmsFullTxtPresent = text.trim().length > 0;
    }
    if (robotsRes && robotsRes.ok) {
      aiCrawlers = parseAiCrawlerDirectives(await robotsRes.text());
    }

    return {
      origin,
      llmsTxtPresent,
      llmsFullTxtPresent,
      llmsTxtBytes,
      aiCrawlers,
      provenance: "measured",
    };
  } catch {
    return {
      origin,
      llmsTxtPresent: false,
      llmsFullTxtPresent: false,
      llmsTxtBytes: 0,
      aiCrawlers,
      provenance: "unavailable",
    };
  }
}

export function generateLlmsTxt(input: {
  siteName: string;
  summary: string;
  pages: Array<{ title: string; url: string; description?: string }>;
  entities?: string[];
}): string {
  const lines: string[] = [
    `# ${input.siteName}`,
    "",
    `> ${input.summary}`,
    "",
  ];

  if (input.entities && input.entities.length > 0) {
    lines.push("## Verified Entities", "");
    for (const ent of input.entities) {
      lines.push(`- ${ent}`);
    }
    lines.push("");
  }

  lines.push("## Primary Pages", "");
  for (const page of input.pages.slice(0, 25)) {
    const desc = page.description ? `: ${page.description}` : "";
    lines.push(`- [${page.title}](${page.url})${desc}`);
  }
  lines.push("");
  return lines.join("\n");
}
