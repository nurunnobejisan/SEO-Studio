import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("/daily-session permanent redirect", () => {
  it("is declared as a server-side 308 in next.config.mjs", async () => {
    // A variable specifier avoids a TS7016 on the untyped .mjs config module.
    const configModule = "../next.config.mjs";
    const { default: config } = (await import(configModule)) as {
      default: {
        redirects(): Promise<Array<{ source: string; destination: string; permanent: boolean }>>;
      };
    };
    const redirects = await config.redirects();
    expect(redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "/daily-session",
          destination: "/",
          permanent: true,
        }),
      ]),
    );
  });

  it("no longer ships a page that returns 200 before a client-side redirect", () => {
    expect(existsSync(path.join(process.cwd(), "src/app/daily-session/page.tsx"))).toBe(false);
  });
});
