import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPOS = [
  {
    slug: "seo-geo-visibility-studio",
    title: "SEO & GEO Visibility Studio",
    description: "4-Step Hospitality SEO & AI Visibility (GEO) Pipeline, Brand-Safety Domain Crawler, and 6-Slide Executive Report Studio.",
    stack: "TypeScript / Next.js",
  },
  {
    slug: "schemacraft-ai",
    title: "SchemaCraft AI",
    description: "Automated Schema.org @graph generator, visual knowledge graph studio, and multi-tab Google Docs exporter.",
    stack: "Python",
  },
  {
    slug: "strategy-list-automation",
    title: "Strategy List Automation",
    description: "Crawl any site, audit 166 directories and citation sources in real time, and export a Google Sheets-ready directory strategy list.",
    stack: "Python",
  },
  {
    slug: "seo-visibility-report",
    title: "SEO Visibility Report",
    description: "Python pipeline that turns crawl and performance data into clear SEO visibility reports.",
    stack: "Python",
  },
];

const root = process.cwd();
const syncedDir = path.join(root, "synced-modules");
const manifestPath = path.join(root, "src", "data", "sync-manifest.json");
fs.mkdirSync(syncedDir, { recursive: true });
fs.mkdirSync(path.dirname(manifestPath), { recursive: true });

const targetArg = process.argv[2] || "all";
const results = [];

for (const repo of REPOS) {
  const repoUrl = `https://github.com/nurunnobejisan/${repo.slug}.git`;
  const targetDir = path.join(syncedDir, repo.slug);

  if (targetArg !== "all" && targetArg !== repo.slug && fs.existsSync(manifestPath)) {
    const existing = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const prev = existing.modules?.find((m) => m.repoName === repo.slug);
    if (prev) {
      results.push(prev);
      continue;
    }
  }

  try {
    const tmpDir = path.join(syncedDir, `.tmp-${repo.slug}`);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    execSync(`git clone --depth 1 --branch main ${repoUrl} "${tmpDir}"`, { stdio: "pipe" });

    const sha = execSync(`git -C "${tmpDir}" rev-parse HEAD`, { encoding: "utf8" }).trim();
    const message = execSync(`git -C "${tmpDir}" log -1 --pretty=%s`, { encoding: "utf8" }).trim();

    fs.rmSync(path.join(tmpDir, ".git"), { recursive: true, force: true });
    fs.rmSync(path.join(tmpDir, "node_modules"), { recursive: true, force: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.renameSync(tmpDir, targetDir);

    results.push({
      repoName: repo.slug,
      title: repo.title,
      description: repo.description,
      stack: repo.stack,
      repoUrl: `https://github.com/nurunnobejisan/${repo.slug}`,
      latestCommitSha: sha,
      shortSha: sha.slice(0, 7),
      latestCommitMessage: message,
      lastSyncedAt: new Date().toISOString(),
      status: "synced",
    });
  } catch (err) {
    results.push({
      repoName: repo.slug,
      title: repo.title,
      description: repo.description,
      stack: repo.stack,
      repoUrl: `https://github.com/nurunnobejisan/${repo.slug}`,
      latestCommitSha: "",
      shortSha: "error",
      latestCommitMessage: err instanceof Error ? err.message : "Sync failed",
      lastSyncedAt: new Date().toISOString(),
      status: "error",
    });
  }
}

fs.writeFileSync(
  manifestPath,
  JSON.stringify({ updatedAt: new Date().toISOString(), modules: results }, null, 2) + "\n"
);
console.log(`Synced ${results.length} modules -> ${manifestPath}`);
