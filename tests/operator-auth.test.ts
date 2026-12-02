import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { hasOperatorToken, requireOperator, requiresOperatorAuth } from "@/lib/security/operator";

describe("open/no-auth operator mode", () => {
  it("disables bearer token gate in requireOperator, hasOperatorToken, and requiresOperatorAuth", async () => {
    expect(requiresOperatorAuth("/api/platform/v1/deployments", "POST")).toBe(false);
    expect(requiresOperatorAuth("/api/brain", "GET")).toBe(false);

    const req = new Request("http://localhost:3000/api/property-autofill", { method: "POST" });
    expect(await hasOperatorToken(req)).toBe(true);
    expect(await requireOperator(req)).toEqual({
      ok: true,
      authenticated: true,
      mode: "open",
    });
  });

  it("allows middleware API writes without a token or session cookie", async () => {
    const req = new NextRequest("http://localhost:3000/api/property-autofill", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.10",
      },
    });
    const res = await middleware(req);
    expect(res.status).not.toBe(401);
  });
});
