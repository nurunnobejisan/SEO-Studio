#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPOS = [
  {
    name: "seo-geo-visibility-studio",
    url: "https://github.com/nurunnobejisan/seo-geo-visibility-studio.git",
    stack: "Next.js / TypeScript",
    route: "/tasks/seo-geo-visibility-studio",
  },
  {
    name: "schemacraft-ai",
    url: "https://github.com/nurunnobejisan/schemacraft-ai.git",
    stack: "Python / Flask-like",
    route: "/tasks/schemacraft-ai",
  },
  {
    name: "strategy-list-automation",
    url: "https://github.com/nurunnobejisan/strategy-list-automation.git",
    stack: "Python Serverless",
    route: "/tasks/strategy-list-automation",
  },
  {
    name: "seo-visibility-report",
    url: "https://github.com/nurunnobejisan/seo-visibility-report.git",
    stack: "Static HTML + Python API",
    route: "/tasks/seo-visibility-report",
  },
];

const STRIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "out",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  ".vercel",
]);

function parseArgs(argv) {
  let repo = "all";
  for (const arg of argv.slice(2)) {
    if (arg.startsWith("--repo=")) {
      repo = arg.slice("--repo=".length).trim() || "all";
    }
  }
  return { repo };
}

function shouldStripEntry(name) {
  if (STRIP_DIRS.has(name)) return true;
  if (name === ".env" || name.startsWith(".env.")) return true;
  return false;
}

function copyFilteredDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (shouldStripEntry(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyFilteredDir(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      const target = fs.readlinkSync(srcPath);
      fs.symlinkSync(target, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function runGit(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function syncRepo(repoConfig, rootDir) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `seo-sync-${repoConfig.name}-`));
  const destDir = path.join(rootDir, "synced-modules", repoConfig.name);

  try {
    execFileSync(
      "git",
      ["clone", "--depth", "1", "--branch", "main", repoConfig.url, tmpDir],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    const latestCommitSha = runGit(["rev-parse", "HEAD"], tmpDir);
    const shortSha = runGit(["rev-parse", "--short", "HEAD"], tmpDir);
    const latestCommitMessage = runGit(["log", "-1", "--pretty=%s"], tmpDir);
    const lastCommitDate = runGit(["log", "-1", "--pretty=%cI"], tmpDir);

    fs.rmSync(destDir, { recursive: true, force: true });
    copyFilteredDir(tmpDir, destDir);

    return {
      name: repoConfig.name,
      url: repoConfig.url.replace(/\.git$/, ""),
      stack: repoConfig.stack,
      route: repoConfig.route,
      latestCommitSha,
      shortSha,
      latestCommitMessage,
      lastCommitDate,
      lastSyncedAt: new Date().toISOString(),
      status: "synced",
    };
  } catch (err) {
    return {
      name: repoConfig.name,
      url: repoConfig.url.replace(/\.git$/, ""),
      stack: repoConfig.stack,
      route: repoConfig.route,
      latestCommitSha: null,
      shortSha: null,
      latestCommitMessage: null,
      lastCommitDate: null,
      lastSyncedAt: new Date().toISOString(),
      status: "error",
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function main() {
  const { repo } = parseArgs(process.argv);
  const rootDir = process.cwd();
  const manifestPath = path.join(rootDir, "src", "data", "sync-manifest.json");

  let existingRepos = {};
  if (fs.existsSync(manifestPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (existing && Array.isArray(existing.repos)) {
        for (const item of existing.repos) {
          if (item && item.name) existingRepos[item.name] = item;
        }
      }
    } catch {
      existingRepos = {};
    }
  }

  const targets =
    repo === "all" ? REPOS : REPOS.filter((r) => r.name === repo);

  if (targets.length === 0) {
    console.error(`Unknown repo "${repo}". Valid options: all, ${REPOS.map((r) => r.name).join(", ")}`);
    process.exit(1);
  }

  for (const target of targets) {
    console.log(`Syncing ${target.name}...`);
    const result = syncRepo(target, rootDir);
    existingRepos[target.name] = result;
    console.log(`  -> ${result.status}${result.shortSha ? ` (${result.shortSha})` : ""}`);
  }

  const orderedRepos = REPOS.map(
    (r) =>
      existingRepos[r.name] ?? {
        name: r.name,
        url: r.url.replace(/\.git$/, ""),
        stack: r.stack,
        route: r.route,
        latestCommitSha: null,
        shortSha: null,
        latestCommitMessage: null,
        lastCommitDate: null,
        lastSyncedAt: null,
        status: "error",
      }
  );

  const manifest = {
    lastSyncedAt: new Date().toISOString(),
    repos: orderedRepos,
  };

  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(`Updated ${manifestPath}`);
}

main();
