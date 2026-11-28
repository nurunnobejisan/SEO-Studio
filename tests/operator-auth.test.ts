import { describe, expect, it } from "vitest";
import { PROTECTED_GET_ROUTE_PREFIXES, requiresOperatorAuth } from "@/lib/security/operator";

describe("middleware operator-auth coverage", () => {
  it("protects every state-changing /api request", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(requiresOperatorAuth("/api/anything", method), `${method} /api/anything`).toBe(true);
    }
  });

  it("leaves the sign-in route public so a session can be obtained", () => {
    expect(requiresOperatorAuth("/api/platform/session", "POST")).toBe(false);
    expect(requiresOperatorAuth("/api/platform/session", "GET")).toBe(false);
  });

  it("protects the costly GET routes including GSC and the client roster", () => {
    expect(PROTECTED_GET_ROUTE_PREFIXES).toContain("/api/gsc");
    expect(PROTECTED_GET_ROUTE_PREFIXES).toContain("/api/properties");
    for (const prefix of PROTECTED_GET_ROUTE_PREFIXES) {
      expect(requiresOperatorAuth(`${prefix}/detail`, "GET"), `${prefix}/detail`).toBe(true);
    }
  });

  it("leaves read-only health and non-API routes public", () => {
    expect(requiresOperatorAuth("/api/platform/health", "GET")).toBe(false);
    expect(requiresOperatorAuth("/api/tasks/summary", "GET")).toBe(false);
    expect(requiresOperatorAuth("/dashboard", "GET")).toBe(false);
  });

  it("does not gate CORS preflight requests", () => {
    expect(requiresOperatorAuth("/api/full-audit", "OPTIONS")).toBe(false);
  });
});
