import fs from "node:fs";
import path from "node:path";

const watchlistPath = process.argv[2] || path.join(process.cwd(), "watchlists", "sample-watchlist.csv");
if (!fs.existsSync(watchlistPath)) {
  console.error(`Watchlist not found: ${watchlistPath}`);
  process.exit(1);
}

const urls = fs
  .readFileSync(watchlistPath, "utf8")
  .split(/\r?\n/)
  .map((l) => l.split(",")[0]?.trim())
  .filter((u) => u && /^https?:\/\//i.test(u));

const reportsDir = path.join(process.cwd(), "watchlists", "reports");
fs.mkdirSync(reportsDir, { recursive: true });

const lines = [`# Fleet Watchlist Report (${new Date().toISOString().slice(0, 10)})`, ""];
for (const u of urls) {
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(10000) });
    lines.push(`- ${u} -> HTTP ${res.status}`);
  } catch (err) {
    lines.push(`- ${u} -> ERROR (${err instanceof Error ? err.message : "unknown"})`);
  }
}

const outPath = path.join(reportsDir, `diff-${new Date().toISOString().slice(0, 10)}.md`);
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(`Wrote ${outPath}`);
