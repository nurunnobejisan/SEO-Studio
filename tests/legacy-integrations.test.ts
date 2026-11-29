import { afterEach, describe, expect, it } from "vitest";
import {
  ALLOW_GOOGLE_WORKSPACE_ENV,
  isLegacyGoogleIntegrationEnabled,
} from "../src/lib/security/legacy-integrations";
import { isGoogleConfigured as isGscConfigured } from "../src/core/gsc/client";

const KEYS = [
  ALLOW_GOOGLE_WORKSPACE_ENV,
  "GOOGLE_SERVICE_ACCOUNT_B64",
  "GOOGLE_SERVICE_ACCOUNT_JSON",
] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, saved);
});

describe("legacy Google integrations are off by default", () => {
  it("requires an explicit non-default operator flag", () => {
    expect(isLegacyGoogleIntegrationEnabled({})).toBe(false);
    expect(isLegacyGoogleIntegrationEnabled({ [ALLOW_GOOGLE_WORKSPACE_ENV]: "off" })).toBe(false);
    for (const value of ["1", "true", "YES"]) {
      expect(isLegacyGoogleIntegrationEnabled({ [ALLOW_GOOGLE_WORKSPACE_ENV]: value })).toBe(true);
    }
  });

  it("ignores service-account credentials unless the flag is set", async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_B64 = "eyJjbGllbnRfZW1haWwiOiJ4In0=";
    delete process.env[ALLOW_GOOGLE_WORKSPACE_ENV];

    // Dynamically import the server-only module after env is set; its check is
    // evaluated at call time, not import time.
    const { isGoogleConfigured: isWorkspaceConfigured } = await import("../src/lib/google");
    expect(isWorkspaceConfigured()).toBe(false);
    expect(isGscConfigured()).toBe(false);

    process.env[ALLOW_GOOGLE_WORKSPACE_ENV] = "true";
    expect(isWorkspaceConfigured()).toBe(true);
    expect(isGscConfigured()).toBe(true);
  });
});
