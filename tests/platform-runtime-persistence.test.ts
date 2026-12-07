import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COLLECTIONS } from "../platform/index.ts";
import { createPersistenceAdapter } from "../src/lib/platform/runtime.ts";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("platform persistence selection", () => {
  it.each([
    {
      name: "local JSONL",
      env: { PLATFORM_STORAGE: "supabase" },
      expectedDir: path.join(process.cwd(), ".platform-data"),
    },
    {
      name: "Vercel /tmp JSONL",
      env: { PLATFORM_STORAGE: "supabase", VERCEL: "1" },
      expectedDir: path.join(os.tmpdir(), "seo-studio-platform"),
    },
  ])("falls back to $name without Supabase URL or credentials", ({ env, expectedDir }) => {
    const selection = createPersistenceAdapter(env);

    expect(selection.storage).toBe("jsonl");
    expect(selection.dataDir).toBe(expectedDir);
  });

  it("fails explicitly when Supabase is configured without member credentials", () => {
    expect(() =>
      createPersistenceAdapter({
        PLATFORM_STORAGE: "supabase",
        SUPABASE_URL: "https://example.supabase.co",
      }),
    ).toThrow("PLATFORM_SUPABASE_ACCESS_TOKEN");
  });

  it("uses the workspace-member JWT, not the anon key, for Supabase requests", async () => {
    const requests: Request[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json", "content-range": "0-0/*" },
      });
    };
    vi.stubGlobal("fetch", fetchImpl);
    const selection = createPersistenceAdapter({
      PLATFORM_STORAGE: "supabase",
      SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
      PLATFORM_SUPABASE_ACCESS_TOKEN: "workspace-member-jwt",
      PLATFORM_WORKSPACE_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });

    await selection.adapter.readAll(COLLECTIONS.auditLog);

    expect(selection.storage).toBe("supabase");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer workspace-member-jwt");
    expect(requests[0]?.headers.get("apikey")).toBe("test-anon-key");
  });
});
