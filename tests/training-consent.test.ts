/**
 * v3 WP8 — per-property training consent tests.
 *
 * Hard rules: default false, explicit human grant required, explicit
 * revocation wins over older grants, malformed records fail closed, and no
 * caller-supplied actor can approve on someone else's behalf.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  applyTrainingConsent,
  filterConsentedRows,
  isTrainingConsented,
  parseTrainingConsentRecord,
  TrainingConsentError,
  type TrainingConsentRecord,
} from "../src/core/training/consent.ts";
import {
  listTrainingConsents,
  setTrainingConsent,
} from "../src/lib/training/consent-store.ts";
import { recordShadowDisagreement } from "../src/lib/review/shadow-recorder.ts";
import { GET as consentGet, POST as consentPost } from "../src/app/api/training-consent/route.ts";

let dataDir: string;

const ADMIN_HEADERS = { cookie: "cw_actor_id=op-1; cw_actor_role=admin" };
const VIEWER_HEADERS = { cookie: "cw_actor_id=viewer-1; cw_actor_role=viewer" };

type RouteRequest = Parameters<typeof consentGet>[0];

function request(url: string, init: RequestInit = {}): RouteRequest {
  return new Request(url, init) as unknown as RouteRequest;
}

function post(body: unknown, headers: Record<string, string> = ADMIN_HEADERS): RouteRequest {
  return request("http://localhost/api/training-consent", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const GRANT: TrainingConsentRecord = {
  propertyId: "prop-1",
  trainingConsent: true,
  updatedAt: "2026-11-29T00:00:00.000Z",
  updatedBy: "op-1",
};

beforeEach(async () => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), "training-consent-"));
  process.env.SEO_STUDIO_DATA_DIR = dataDir;
  process.env.PLATFORM_DEV_AUTH = "1";
  delete process.env.PLATFORM_SESSION_SECRET;
});

afterEach(async () => {
  delete process.env.SEO_STUDIO_DATA_DIR;
  delete process.env.PLATFORM_DEV_AUTH;
  await fs.rm(dataDir, { recursive: true, force: true });
});

describe("training consent core", () => {
  it("defaults to false for missing or malformed property ids", () => {
    expect(isTrainingConsented("prop-1", [])).toBe(false);
    expect(isTrainingConsented("", [GRANT])).toBe(false);
    expect(isTrainingConsented(null, [GRANT])).toBe(false);
  });

  it("lets the last decision win so revocation beats an older grant", () => {
    const revoked = applyTrainingConsent([GRANT], {
      propertyId: "prop-1",
      trainingConsent: false,
      updatedBy: "op-2",
      now: "2026-11-29T01:00:00.000Z",
    });
    expect(isTrainingConsented("prop-1", revoked)).toBe(false);
    expect(revoked).toHaveLength(1);
    expect(revoked[0]).toMatchObject({ trainingConsent: false, updatedBy: "op-2" });
  });

  it("refuses malformed records and anonymous decisions", () => {
    expect(() => parseTrainingConsentRecord({ propertyId: "p", trainingConsent: "yes" })).toThrow(
      TrainingConsentError,
    );
    expect(() =>
      applyTrainingConsent([], { propertyId: "p", trainingConsent: true, updatedBy: "" }),
    ).toThrow(/authenticated updatedBy/);
  });

  it("filters rows by current property consent", () => {
    const rows = [{ propertyId: "prop-1" }, { propertyId: "prop-2" }, { propertyId: null }];
    expect(filterConsentedRows(rows, (row) => row.propertyId, [GRANT])).toEqual([rows[0]]);
  });
});

describe("training consent store", () => {
  it("persists grants and explicit revocations in the runtime data dir", async () => {
    expect(await listTrainingConsents()).toEqual([]);
    await setTrainingConsent({
      propertyId: "prop-1",
      trainingConsent: true,
      updatedBy: "op-1",
    });
    await setTrainingConsent({
      propertyId: "prop-1",
      trainingConsent: false,
      updatedBy: "op-2",
    });
    const records = await listTrainingConsents();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ propertyId: "prop-1", trainingConsent: false, updatedBy: "op-2" });
    expect(await fs.readFile(path.join(dataDir, "training-consent.jsonl"), "utf8")).not.toContain(
      "cw_actor",
    );
  });
});

describe("training consent API", () => {
  it("refuses anonymous and viewer decisions", async () => {
    expect((await consentPost(post({ propertyId: "p", trainingConsent: true }, {}))).status).toBe(401);
    expect(
      (await consentPost(post({ propertyId: "p", trainingConsent: true }, VIEWER_HEADERS))).status,
    ).toBe(401);
    expect((await consentGet(request("http://localhost/api/training-consent", { headers: VIEWER_HEADERS }))).status).toBe(401);
  });

  it("uses the authenticated principal as updatedBy, never the body", async () => {
    const response = await consentPost(
      post({ propertyId: "prop-api", trainingConsent: true, updatedBy: "spoofed" }),
    );
    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      records: Array<{ propertyId: string; trainingConsent: boolean; updatedBy: string }>;
    };
    expect(json.records[0]).toMatchObject({
      propertyId: "prop-api",
      trainingConsent: true,
      updatedBy: "op-1",
    });

    const listed = await consentGet(request("http://localhost/api/training-consent", { headers: ADMIN_HEADERS }));
    const listedJson = (await listed.json()) as { defaultTrainingConsent: boolean };
    expect(listedJson.defaultTrainingConsent).toBe(false);
  });
});

describe("shadow recorder consent", () => {
  async function shadowRow(propertyId: string | undefined, output: string) {
    const id = await recordShadowDisagreement({
      task: "metadata_generation",
      input: { text: "Example Hotel" },
      adapterOutput: output,
      standardOutput: `standard-${output}`,
      propertyId,
    });
    expect(id).toBeTruthy();
    const raw = await fs.readFile(
      path.join(dataDir, "ml-review", "shadow-disagreements.jsonl"),
      "utf8",
    );
    return JSON.parse(raw.trim().split("\n").at(-1) ?? "{}") as {
      propertyId?: string | null;
      metadata: { consent: boolean; tenantId: string };
    };
  }

  it("records false without a property or grant, and true only after consent", async () => {
    expect((await shadowRow(undefined, "a")).metadata.consent).toBe(false);
    expect((await shadowRow("prop-ungranted", "b")).metadata.consent).toBe(false);

    await setTrainingConsent({
      propertyId: "prop-granted",
      trainingConsent: true,
      updatedBy: "op-1",
    });
    const granted = await shadowRow("prop-granted", "c");
    expect(granted).toMatchObject({ propertyId: "prop-granted" });
    expect(granted.metadata).toMatchObject({ consent: true, tenantId: "shadow:prop-granted" });

    await setTrainingConsent({
      propertyId: "prop-granted",
      trainingConsent: false,
      updatedBy: "op-1",
    });
    expect((await shadowRow("prop-granted", "d")).metadata.consent).toBe(false);
  });
});
