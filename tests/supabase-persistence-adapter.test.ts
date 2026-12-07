import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  COLLECTIONS,
  createSupabasePersistenceAdapter,
  type CollectionName,
} from "../platform/index.ts";
import type { Database, Json } from "../src/lib/supabase/database.types.ts";

const WORKSPACE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WORKSPACE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

interface CapturedRequest {
  url: URL;
  method: string;
  body: unknown;
  authorization: string | null;
}

class TestWebSocket implements WebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  readonly CONNECTING = 0 as const;
  readonly OPEN = 1 as const;
  readonly CLOSING = 2 as const;
  readonly CLOSED = 3 as const;
  readonly readyState = TestWebSocket.CLOSED;
  readonly url: string;
  readonly protocol = "";
  binaryType: BinaryType = "blob";
  bufferedAmount = 0;
  extensions = "";
  onopen: WebSocket["onopen"] = null;
  onmessage: WebSocket["onmessage"] = null;
  onclose: WebSocket["onclose"] = null;
  onerror: WebSocket["onerror"] = null;

  constructor(address: string | URL) {
    this.url = address.toString();
  }

  close(): void {}
  send(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
  dispatchEvent(): boolean {
    return true;
  }
}

function createTestClient(rows: unknown[] = []) {
  const requests: CapturedRequest[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const method = request.method;
    const body = method === "GET" || method === "DELETE" ? null : await request.json();
    requests.push({
      url,
      method,
      body,
      authorization: request.headers.get("authorization"),
    });

    if (method === "GET") {
      const workspace = url.searchParams.get("workspace_id")?.replace(/^eq\./, "");
      const collection = url.searchParams.get("collection")?.replace(/^eq\./, "");
      const filtered = rows.filter((entry) => {
        if (typeof entry !== "object" || entry === null) return false;
        const row = entry as Record<string, unknown>;
        return row.workspace_id === workspace && row.collection === collection;
      });
      return new Response(JSON.stringify(filtered), {
        status: 200,
        headers: { "content-type": "application/json", "content-range": `0-${filtered.length - 1}/*` },
      });
    }

    return new Response(null, { status: 204 });
  };

  const client = createClient<Database>(
    "https://example.supabase.co",
    "test-anon-key",
    { global: { fetch: fetchImpl }, realtime: { transport: TestWebSocket } },
  );
  return { client, requests };
}

function platformRow(input: {
  workspaceId: string;
  collection: CollectionName;
  recordKey: string;
  payload: Json;
}) {
  return {
    workspace_id: input.workspaceId,
    collection: input.collection,
    record_key: input.recordKey,
    payload: input.payload,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

const auditEntry = {
  sequence: 1,
  id: "event-1",
  at: "2026-01-01T00:00:00.000Z",
  actor: "alice",
  role: "admin" as const,
  action: "patch.approve",
  previousHash: "",
  hash: "sha256",
};

describe("Supabase persistence adapter", () => {
  it("reads only validated rows from its configured workspace and collection", async () => {
    const { client, requests } = createTestClient([
      platformRow({
        workspaceId: WORKSPACE_A,
        collection: COLLECTIONS.auditLog,
        recordKey: auditEntry.id,
        payload: auditEntry,
      }),
      platformRow({
        workspaceId: WORKSPACE_B,
        collection: COLLECTIONS.auditLog,
        recordKey: "event-other",
        payload: { ...auditEntry, id: "event-other" },
      }),
      platformRow({
        workspaceId: WORKSPACE_A,
        collection: COLLECTIONS.deployments,
        recordKey: "deployment-1",
        payload: { not: "an audit record" },
      }),
    ]);
    const adapter = createSupabasePersistenceAdapter({ client, workspaceId: WORKSPACE_A });

    await expect(adapter.readAll(COLLECTIONS.auditLog)).resolves.toEqual([auditEntry]);
    expect(requests[0]?.url.searchParams.get("workspace_id")).toBe(`eq.${WORKSPACE_A}`);
    expect(requests[0]?.url.searchParams.get("collection")).toBe(`eq.${COLLECTIONS.auditLog}`);
    expect(requests[0]?.authorization).toBe("Bearer test-anon-key");
  });

  it("validates writes, enforces stable keys, and blocks audit-log mutation", async () => {
    const { client, requests } = createTestClient();
    const adapter = createSupabasePersistenceAdapter({ client, workspaceId: WORKSPACE_A });
    const credential = {
      id: "credential-1",
      platform: "shopify" as const,
      label: "Store",
      meta: { shop: "example.myshopify.com" },
      secret: "sealed",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    await adapter.append(COLLECTIONS.auditLog, auditEntry);
    await adapter.put(COLLECTIONS.credentials, credential.id, credential);
    await adapter.remove(COLLECTIONS.credentials, credential.id);

    await expect(
      adapter.put(COLLECTIONS.credentials, "wrong-key", credential),
    ).rejects.toThrow("Persistence key does not match");
    await expect(adapter.remove(COLLECTIONS.auditLog, auditEntry.id)).rejects.toThrow(
      "append-only",
    );
    await expect(adapter.put(COLLECTIONS.auditLog, auditEntry.id, auditEntry)).rejects.toThrow(
      "append-only",
    );
    await expect(
      adapter.append(COLLECTIONS.auditLog, { id: "invalid" }),
    ).rejects.toThrow();

    expect(requests.map((request) => request.method)).toEqual(["POST", "POST", "DELETE"]);
    expect(requests[0]?.url.searchParams.get("workspace_id")).toBeNull();
    expect(requests[1]?.url.searchParams.get("workspace_id")).toBeNull();
    expect(requests[2]?.url.searchParams.get("workspace_id")).toBe(`eq.${WORKSPACE_A}`);
    expect(requests[0]?.body).toMatchObject({
      workspace_id: WORKSPACE_A,
      collection: COLLECTIONS.auditLog,
      record_key: auditEntry.id,
    });
  });

  it("rejects malformed rows returned from Supabase instead of trusting JSONB", async () => {
    const { client } = createTestClient([
      platformRow({
        workspaceId: WORKSPACE_A,
        collection: COLLECTIONS.auditLog,
        recordKey: "bad-event",
        payload: { id: "bad-event" },
      }),
    ]);
    const adapter = createSupabasePersistenceAdapter({ client, workspaceId: WORKSPACE_A });

    await expect(adapter.readAll(COLLECTIONS.auditLog)).rejects.toThrow();
  });
});
