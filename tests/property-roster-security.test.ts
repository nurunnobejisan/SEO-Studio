import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/properties/search/route";
import { createSessionToken } from "@/lib/platform/session";
import roster from "@/data/trained-properties.json";

const TOKEN = "test-operator-token-0123456789abcdef";
const SECRET = "test-session-secret-0123456789abcdef";
const originalToken = process.env.SEO_STUDIO_API_BEARER_TOKEN;
const originalSecret = process.env.PLATFORM_SESSION_SECRET;

beforeAll(() => {
  process.env.SEO_STUDIO_API_BEARER_TOKEN = TOKEN;
  process.env.PLATFORM_SESSION_SECRET = SECRET;
});

afterAll(() => {
  if (originalToken === undefined) delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
  else process.env.SEO_STUDIO_API_BEARER_TOKEN = originalToken;
  if (originalSecret === undefined) delete process.env.PLATFORM_SESSION_SECRET;
  else process.env.PLATFORM_SESSION_SECRET = originalSecret;
});

function request(query: string, headers: Record<string, string> = {}) {
  return GET(
    new NextRequest(`http://localhost/api/properties/search?q=${encodeURIComponent(query)}`, { headers }),
  );
}

describe("protected property search", () => {
  it("returns 401 without a token or session", async () => {
    const res = await request("arrive");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { code: string };
    expect(body.code).toMatch(/unauthorized|operator_auth_unconfigured/);
  });

  it("returns at most 20 matches to a bearer token holder", async () => {
    const res = await request("arrive", { authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { matches: Array<{ id: string; name: string }> };
    expect(body.matches.length).toBeGreaterThan(0);
    expect(body.matches.length).toBeLessThanOrEqual(20);
    expect(body.matches.every((p) => p.name.toLowerCase().includes("arrive"))).toBe(true);
    expect(body.matches.every((p) => typeof p.id === "string" && p.id.length > 0)).toBe(true);
  });

  it("accepts a signed operator session cookie", async () => {
    const token = await createSessionToken({ id: "operator", role: "admin" });
    const res = await request("arrive", { cookie: `cw_session=${token}` });
    expect(res.status).toBe(200);
  });

  it("requires at least two characters", async () => {
    const res = await request("a", { authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ total: 0, matches: [] });
  });
});

describe("no roster in public code", () => {
  it("client components never import the roster JSON", () => {
    const root = resolve(__dirname, "..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (full.endsWith(".tsx") || full.endsWith(".ts")) files.push(full);
      }
    };
    walk(join(root, "src/components"));
    walk(join(root, "src/lib"));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      expect(readFileSync(file, "utf8"), file).not.toContain("trained-properties.json");
    }

    const setup = readFileSync(join(root, "src/components/SetupStep.tsx"), "utf8");
    expect(setup).toContain("Add property by URL");
    expect(setup).toContain("Sign in to search trained properties");
    expect(setup).toContain("/api/properties/search?q=");

    for (const name of ["PropertySwitcher.tsx", "AppCommandPalette.tsx"]) {
      const source = readFileSync(join(root, "src/components/shell", name), "utf8");
      expect(source, name).toContain("useOperatorSignedIn");
      expect(source, name).toContain("query.trim().length < 2");
    }
    const switcher = readFileSync(join(root, "src/components/shell/PropertySwitcher.tsx"), "utf8");
    expect(switcher).toContain("Sign in to search trained properties");
    const palette = readFileSync(join(root, "src/components/shell/AppCommandPalette.tsx"), "utf8");
    expect(palette).toContain("add property by url");
  });

  it("bundle guard fails on a leaked name and passes without it", () => {
    const script = resolve(__dirname, "../scripts/check-no-roster-in-bundle.mjs");
    const dir = mkdtempSync(join(tmpdir(), "roster-bundle-"));
    try {
      const name = (roster as Array<{ name: string }>)[2].name;
      writeFileSync(join(dir, "chunk.js"), `const a=${JSON.stringify(name)};`);
      const bad = spawnSync(process.execPath, [script, "--dir", dir], { encoding: "utf8" });
      expect(bad.status).toBe(1);
      expect(bad.stderr).toContain("Client roster names found");

      rmSync(join(dir, "chunk.js"));
      const good = spawnSync(process.execPath, [script, "--dir", dir], { encoding: "utf8" });
      expect(good.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
