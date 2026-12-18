export type ProvenanceTag = "measured" | "estimated" | "unavailable";

export type AiCrawlerName =
  | "GPTBot"
  | "OAI-SearchBot"
  | "ClaudeBot"
  | "PerplexityBot"
  | "Google-Extended"
  | "CCBot";

export interface AiCrawlerStatus {
  bot: AiCrawlerName;
  allowed: boolean;
  matchedRule: string;
  provenance: ProvenanceTag;
}

export interface RobotsAnalysisResult {
  sitemaps: string[];
  userAgents: string[];
  disallowCount: number;
  allowCount: number;
  aiCrawlers: AiCrawlerStatus[];
  score: number;
  provenance: ProvenanceTag;
}

const AI_CRAWLERS: AiCrawlerName[] = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
];

interface RuleBlock {
  agents: string[];
  allows: string[];
  disallows: string[];
}

export function analyzeRobotsTxt(raw: string): RobotsAnalysisResult {
  const lines = raw.split(/\r?\n/);
  const sitemaps: string[] = [];
  const blocks: RuleBlock[] = [];
  let current: RuleBlock | null = null;
  let disallowCount = 0;
  let allowCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0]?.trim() ?? "";
    if (!line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();

    if (key === "sitemap" && val) {
      sitemaps.push(val);
    } else if (key === "user-agent") {
      if (!current || current.allows.length > 0 || current.disallows.length > 0) {
        current = { agents: [], allows: [], disallows: [] };
        blocks.push(current);
      }
      if (val) current.agents.push(val);
    } else if (key === "disallow") {
      if (!current) {
        current = { agents: ["*"], allows: [], disallows: [] };
        blocks.push(current);
      }
      current.disallows.push(val);
      if (val) disallowCount += 1;
    } else if (key === "allow") {
      if (!current) {
        current = { agents: ["*"], allows: [], disallows: [] };
        blocks.push(current);
      }
      current.allows.push(val);
      if (val) allowCount += 1;
    }
  }

  const userAgents = Array.from(new Set(blocks.flatMap((b) => b.agents)));

  const aiCrawlers: AiCrawlerStatus[] = AI_CRAWLERS.map((bot) => {
    const specific = blocks.find((b) =>
      b.agents.some((a) => a.toLowerCase() === bot.toLowerCase())
    );
    const wildcard = blocks.find((b) => b.agents.includes("*"));
    const target = specific ?? wildcard;

    if (!target) {
      return {
        bot,
        allowed: true,
        matchedRule: "Implicit allow (no matching rule)",
        provenance: "measured",
      };
    }

    const blockedRoot = target.disallows.includes("/");
    const allowedRoot = target.allows.includes("/");

    if (blockedRoot && !allowedRoot) {
      return {
        bot,
        allowed: false,
        matchedRule: `Disallow: / (${specific ? bot : "*"})`,
        provenance: "measured",
      };
    }

    return {
      bot,
      allowed: true,
      matchedRule: allowedRoot
        ? `Allow: / (${specific ? bot : "*"})`
        : `Permitted (${specific ? bot : "*"})`,
      provenance: "measured",
    };
  });

  const allowedBots = aiCrawlers.filter((c) => c.allowed).length;
  const sitemapBonus = sitemaps.length > 0 ? 20 : 0;
  const botScore = Math.round((allowedBots / AI_CRAWLERS.length) * 80);
  const score = Math.min(100, botScore + sitemapBonus);

  return {
    sitemaps,
    userAgents,
    disallowCount,
    allowCount,
    aiCrawlers,
    score,
    provenance: "measured",
  };
}

export interface LlmsTxtInput {
  siteName: string;
  domain: string;
  summary: string;
  keyPages?: Array<{ title: string; url: string; note?: string }>;
}

export function generateLlmsTxt(input: LlmsTxtInput): string {
  const cleanDomain = input.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const pages =
    input.keyPages && input.keyPages.length > 0
      ? input.keyPages
      : [
          { title: "Home", url: `https://${cleanDomain}/`, note: "Primary landing page" },
          { title: "Sitemap", url: `https://${cleanDomain}/sitemap.xml`, note: "XML index" },
        ];

  const lines = [
    `# ${input.siteName || cleanDomain}`,
    "",
    `> ${input.summary || `Official AI-readable overview for ${cleanDomain}.`}`,
    "",
    "## Core Resources",
    ...pages.map((p) => `- [${p.title}](${p.url})${p.note ? `: ${p.note}` : ""}`),
    "",
    "## Crawler Policy",
    "- Preferred Citation: Include canonical URL and brand name.",
    "- Provenance: Generated deterministically by SEO-Studio v5.0.",
  ];

  return lines.join("\n");
}
