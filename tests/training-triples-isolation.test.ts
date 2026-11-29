/**
 * WS1 PR 1c — the shared JSONL training store is tenant-scoped on read,
 * write dedupe and review. A foreign triple must look like it does not exist.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET as triplesGet, POST as triplesPost } from "../src/app/api/training-triples/route.ts";
import {
  GET as reviewGet,
  POST as reviewPost,
} from "../src/app/api/training-triples/review/route.ts";
import type { TrainingTriple } from "../src/core/training/dataset.ts";

const ORG_A = "org_a";
const ORG_B = "org_b";
const URL = "https://hotel.example/restaurant";
const ENV_SNAPSHOT = { ...process.env };

function request(method: string, url: string, org: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      cookie: `cw_actor_id=user-${org}; cw_actor_role=admin; cw_actor_org=${org}`,
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function captureBody(extra: Record<string, unknown> = {}) {
  return {
    url: URL,
    audit: { score: 70 },
    expertFix: { meta_description: "A measured description" },
    consent: true,
    tosAccepted: true,
    provenance: "estimated",
    ...extra,
  };
}

let dataDir: string;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "seo-training-iso-"));
  process.env.SEO_STUDIO_DATA_DIR = dataDir;
  process.env.PLATFORM_DEV_AUTH = "1";
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) delete process.env[key];
  }
  Object.assign(process.env, ENV_SNAPSHOT);
});

async function stored(): Promise<TrainingTriple[]> {
  const raw = await readFile(path.join(dataDir, "training-triples.jsonl"), "utf8");
  return raw.split("\n").filter(Boolean).map((line) => JSON.parse(line) as TrainingTriple);
}

describe("WS1 PR 1c — training-triple tenant isolation", () => {
  it("lets two tenants capture identical content without cross-tenant dedupe", async () => {
    const first = await triplesPost(request("POST", "http://localhost/api/training-triples", ORG_A, captureBody()));
    const second = await triplesPost(request("POST", "http://localhost/api/training-triples", ORG_B, captureBody()));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await stored()).toHaveLength(2);

    const seenA = await triplesGet(request("GET", "http://localhost/api/training-triples", ORG_A));
    const bodyA = (await seenA.json()) as { triples: TrainingTriple[]; total: number };
    expect(bodyA.total).toBe(1);
    expect(bodyA.triples[0]?.tenantId).toBe(ORG_A);

    const seenB = await triplesGet(request("GET", "http://localhost/api/training-triples", ORG_B));
    const bodyB = (await seenB.json()) as { triples: TrainingTriple[]; total: number };
    expect(bodyB.total).toBe(1);
    expect(bodyB.triples[0]?.tenantId).toBe(ORG_B);
  });

  it("ignores a client-supplied tenantId", async () => {
    const response = await triplesPost(
      request("POST", "http://localhost/api/training-triples", ORG_A, captureBody({ tenantId: ORG_B })),
    );
    expect(response.status).toBe(200);
    expect((await stored())[0]?.tenantId).toBe(ORG_A);
  });

  it("returns 404 when reviewing another tenant's triple and leaves it untouched", async () => {
    await triplesPost(request("POST", "http://localhost/api/training-triples", ORG_A, captureBody()));
    const triple = (await stored())[0]!;

    const foreign = await reviewPost(
      request("POST", "http://localhost/api/training-triples/review", ORG_B, {
        id: triple.id,
        quality: "gold",
      }),
    );
    expect(foreign.status).toBe(404);
    expect((await stored())[0]?.quality).toBe("raw");
    expect((await stored())[0]?.humanReviewed).toBeUndefined();

    const own = await reviewPost(
      request("POST", "http://localhost/api/training-triples/review", ORG_A, {
        id: triple.id,
        quality: "reviewed",
      }),
    );
    expect(own.status).toBe(200);
    expect((await stored())[0]).toMatchObject({ quality: "reviewed", humanReviewed: true });
  });

  it("does not list another tenant's triples in the review queue", async () => {
    const file = path.join(dataDir, "training-triples.jsonl");
    const foreign: TrainingTriple = {
      id: "foreign-1",
      url: URL,
      audit: {},
      expertFix: {},
      quality: "gold",
      capturedAt: new Date().toISOString(),
      contentHash: "abc",
      consent: true,
      tenantId: ORG_B,
      provenance: "estimated",
      pack: "hotel",
      pageType: "hotel",
    };
    await writeFile(file, `${JSON.stringify(foreign)}\n`, "utf8");

    const response = await reviewGet(request("GET", "http://localhost/api/training-triples/review", ORG_A));
    const body = (await response.json()) as { triples: TrainingTriple[]; total: number };
    expect(body.total).toBe(0);
    expect(body.triples).toEqual([]);
  });

  it("does not trust a propertyId without a verified client_members mapping", async () => {
    const response = await triplesPost(
      request("POST", "http://localhost/api/training-triples", ORG_A, captureBody({ propertyId: "some-property" })),
    );
    expect(response.status).toBe(400);
    expect(await stored().catch(() => [])).toHaveLength(0);
  });
});
