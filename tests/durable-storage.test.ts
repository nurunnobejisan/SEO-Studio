import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROOT = process.cwd();
const ENV_KEYS = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NODE_ENV", "ALLOW_EPHEMERAL_STORAGE"] as const;
type EnvKey = (typeof ENV_KEYS)[number];
let saved: Record<EnvKey, string | undefined> | null = null;

function putEnv(key: EnvKey, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, key);
  else Reflect.set(process.env, key, value);
}

function setEnv(values: Partial<Record<EnvKey, string | undefined>>): void {
  for (const key of ENV_KEYS) putEnv(key, values[key]);
}

function snapshotEnv(): void {
  saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]])) as Record<EnvKey, string | undefined>;
}

afterEach(() => {
  if (saved) {
    for (const key of ENV_KEYS) putEnv(key, saved[key]);
  }
  saved = null;
  vi.unstubAllEnvs();
});

describe("production storage guard", () => {
  it("returns 503 storage_not_configured when Supabase is missing in production", async () => {
    snapshotEnv();
    setEnv({ NODE_ENV: "production", SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined });
    const { GET } = await import("@/app/api/tasks/site-crawl/runs/route");
    const res = await GET(new Request("http://localhost/api/tasks/site-crawl/runs"));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: string; error: string };
    expect(body.code).toBe("storage_not_configured");
    expect(body.error).toContain("SUPABASE_URL");
    expect(body.error).toContain("SETUP_FREE_STACK.md");
  });

  it("allows the in-memory fallback in development and with the explicit opt-in", async () => {
    snapshotEnv();
    setEnv({
      NODE_ENV: "development",
      SUPABASE_URL: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
      ALLOW_EPHEMERAL_STORAGE: undefined,
    });
    const { memoryStoreAllowed } = await import("@/core/storage");
    expect(memoryStoreAllowed()).toBe(true);
    putEnv("NODE_ENV", "production");
    expect(memoryStoreAllowed()).toBe(false);
    putEnv("ALLOW_EPHEMERAL_STORAGE", "true");
    expect(memoryStoreAllowed()).toBe(true);
  });
});

describe("durable crawl across module instances", () => {
  it("steps a run from a fresh module with an empty memory Map", async () => {
    snapshotEnv();
    setEnv({
      NODE_ENV: "production",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
      ALLOW_EPHEMERAL_STORAGE: undefined,
    });

    const rows: Record<string, Record<string, unknown>[]> = { crawl_runs: [], crawl_pages: [] };
    const query = (table: string, op: "insert" | "upsert" | "update" | "select", payload?: unknown) => {
      const filters: Array<[string, unknown]> = [];
      const run = () => {
        let result = rows[table];
        for (const [key, value] of filters) {
          result = result.filter((r) => r[key] === value);
        }
        if (op === "insert") {
          const row = { id: crypto.randomUUID(), ...(payload as Record<string, unknown>) };
          rows[table].push(row);
          return { data: row, error: null };
        }
        if (op === "upsert") {
          for (const input of payload as Array<Record<string, unknown>>) {
            const idx = rows[table].findIndex(
              (r) => r.crawl_run_id === input.crawl_run_id && r.url === input.url,
            );
            if (idx >= 0) rows[table][idx] = { ...rows[table][idx], ...input };
            else rows[table].push({ id: crypto.randomUUID(), ...input });
          }
          return { data: payload, error: null };
        }
        if (op === "update") {
          for (const row of result) Object.assign(row, payload as Record<string, unknown>);
          return { data: result[0] ?? null, error: null };
        }
        return { data: result, error: null };
      };
      const builder: Record<string, unknown> = {
        select: () => builder,
        insert: () => builder,
        upsert: () => builder,
        update: () => builder,
        eq: (key: string, value: unknown) => {
          filters.push([key, value]);
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          const result = run() as { data: Record<string, unknown>[] };
          return { data: result.data[0] ?? null, error: null };
        },
        single: async () => run(),
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      };
      // Rebind the op through the first mutating call used by storage.ts.
      builder.insert = (input: unknown) => query(table, "insert", input);
      builder.upsert = (input: unknown) => query(table, "upsert", input);
      builder.update = (input: unknown) => query(table, "update", input);
      return builder;
    };

    vi.resetModules();
    vi.doMock("@/lib/supabase", () => ({
      isSupabaseConfigured: () => true,
      getSupabase: () => ({ from: (table: string) => query(table, "select") }),
    }));

    const first = await import("@/core/crawler/storage");
    const run = await first.createCrawlRun({
      propertyId: null,
      taskRunId: null,
      startUrl: "https://www.example.com/",
      maxPages: 10,
      crawlDepth: 2,
      includePatterns: [],
      excludePatterns: [],
      queueState: { robots: { raw: "" }, sitemapStatuses: [] } as never,
      pagesDiscovered: 1,
    });

    vi.resetModules();
    const fresh = await import("@/core/crawler/storage");
    const stepped = await fresh.updateCrawlRunProgress(run.id, { status: "completed", pagesCrawled: 1 });
    await fresh.upsertCrawlPages(run.id, [
      {
        crawlRunId: run.id,
        url: "https://www.example.com/",
        finalUrl: "https://www.example.com/",
        statusCode: 200,
        redirectChain: [],
        canonical: null,
        robotsMeta: null,
        title: "Example",
        metaDescription: null,
        h1H6: [],
        wordCount: 10,
        contentHash: "hash",
        images: [],
        internalLinks: [],
        externalLinks: [],
        hreflang: [],
        jsonLd: [],
        openGraph: {},
        responseTimeMs: 1,
        depth: 0,
        inSitemap: true,
        needsJsRendering: false,
        issues: [],
        crawledAt: new Date().toISOString(),
      },
    ]);
    const pages = await fresh.getCrawlPages(run.id);

    expect(stepped?.status).toBe("completed");
    expect(pages).toHaveLength(1);
    expect(pages[0].url).toBe("https://www.example.com/");
    vi.doUnmock("@/lib/supabase");
  });
});

describe("migration column parity", () => {
  const storageSource = readFileSync(path.join(ROOT, "src/core/crawler/storage.ts"), "utf8");
  const runsSource = readFileSync(path.join(ROOT, "src/core/runs.ts"), "utf8");
  const crawlSql = readFileSync(path.join(ROOT, "supabase/migrations/0003_site_crawl.sql"), "utf8");
  const runsSql = readFileSync(path.join(ROOT, "supabase/migrations/0002_task_runs.sql"), "utf8");

  function sqlColumns(sql: string, table: string): Set<string> {
    const block = sql.match(new RegExp(`create table if not exists public\\.${table}\\s*\\(([\\s\\S]*?)\\n\\);`));
    expect(block, `${table} table definition is missing`).not.toBeNull();
    return new Set(
      (block?.[1] ?? "")
        .split("\n")
        .map((line) => line.trim().match(/^([a-z0-9_]+)\s+/)?.[1])
        .filter((value): value is string => Boolean(value)),
    );
  }

  function keysAfter(source: string, marker: string): Set<string> {
    const start = source.indexOf(marker);
    expect(start, `missing ${marker}`).toBeGreaterThanOrEqual(0);
    const open = source.indexOf("{", start + marker.length - 1);
    let depth = 0;
    let close = open;
    for (let i = open; i < source.length; i += 1) {
      if (source[i] === "{") depth += 1;
      if (source[i] === "}" && --depth === 0) {
        close = i;
        break;
      }
    }
    const body = source.slice(open, close);
    return new Set([...body.matchAll(/^\s{6}([a-z_]+):/gm)].map((m) => m[1]));
  }

  function mappedRowKeys(source: string, mapper: string): Set<string> {
    const start = source.indexOf(`function ${mapper}`);
    const end = source.indexOf("\n}", start);
    const body = source.slice(start, end);
    return new Set([...body.matchAll(/row\.([a-z0-9_]+)/g)].map((m) => m[1]));
  }

  it("covers every crawl_runs and crawl_pages key used by storage.ts", () => {
    const runColumns = sqlColumns(crawlSql, "crawl_runs");
    const pageColumns = sqlColumns(crawlSql, "crawl_pages");
    const insertedRuns = keysAfter(storageSource, '.from("crawl_runs")\n    .insert({');
    const insertedPages = keysAfter(storageSource, '.from("crawl_pages").upsert(');
    for (const key of [...insertedRuns, ...mappedRowKeys(storageSource, "mapRunRow")]) {
      expect(runColumns.has(key), `crawl_runs.${key} is missing from the migration`).toBe(true);
    }
    for (const key of [...insertedPages, ...mappedRowKeys(storageSource, "mapPageRow")]) {
      expect(pageColumns.has(key), `crawl_pages.${key} is missing from the migration`).toBe(true);
    }
  });

  it("covers every task_runs key used by runs.ts", () => {
    const columns = sqlColumns(runsSql, "task_runs");
    const inserted = keysAfter(runsSource, '.from("task_runs")\n    .insert({');
    for (const key of [...inserted, ...mappedRowKeys(runsSource, "mapRowToRecord")]) {
      expect(columns.has(key), `task_runs.${key} is missing from the migration`).toBe(true);
    }
  });
});
