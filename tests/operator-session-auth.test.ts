import { describe, expect, it } from "vitest";
import { DELETE, GET, POST } from "@/app/api/platform/session/route";

describe("open/no-auth platform session endpoint", () => {
  it("returns authenticated admin principal on GET, POST, and DELETE without tokens", async () => {
    const getRes = await GET();
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual({
      authenticated: true,
      principal: { id: "operator", role: "admin" },
      devAuth: false,
      signInConfigured: false,
    });

    const postRes = await POST();
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toEqual({
      authenticated: true,
      principal: { id: "operator", role: "admin" },
    });

    const delRes = await DELETE();
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({
      authenticated: true,
      principal: { id: "operator", role: "admin" },
    });
  });
});
