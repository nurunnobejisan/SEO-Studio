import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { handlePropertySearchGet } from "@/lib/properties-search";
import { TRAINED_KEYWORD_DELIVERABLES } from "@/data/trained-keyword-matrices";

describe("W0.3 — Client list privacy and demo-only public fixtures", () => {
  it("removes private client JSON datasets from the working tree", () => {
    expect(existsSync(resolve(process.cwd(), "src/data/trained-properties.json"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "src/config/properties.json"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "src/data/demo-properties.json"))).toBe(true);
  });

  it("does not statically bundle private property JSONs or hardcoded 88 score floor in client UI", () => {
    const setupStep = readFileSync(resolve(process.cwd(), "src/components/SetupStep.tsx"), "utf8");
    expect(setupStep).not.toContain("trained-properties.json");
    expect(setupStep).not.toContain("slidesUrl");
    expect(setupStep).not.toContain("trained client properties");

    const keywordsUi = readFileSync(
      resolve(process.cwd(), "src/components/pages/KeywordsPageClient.tsx"),
      "utf8"
    );
    expect(keywordsUi).not.toContain("Math.max(88");
    expect(keywordsUi).toContain("Demo fixture");
  });

  it("uses only fictional .example.com domains in TRAINED_KEYWORD_DELIVERABLES", () => {
    expect(TRAINED_KEYWORD_DELIVERABLES.length).toBeGreaterThanOrEqual(2);
    for (const item of TRAINED_KEYWORD_DELIVERABLES) {
      expect(item.url).toMatch(/\.example\.com/i);
      expect(item.propertyName).not.toMatch(/springhill|marriott|hilton|elysium|klondike/i);
    }
  });

  it("serves only fictional demo fixtures on unauthenticated GET /api/properties/search", async () => {
    const res = await handlePropertySearchGet(
      new Request("http://localhost:3000/api/properties/search?q=harborview")
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      source: string;
      matches: Array<{ name: string; url: string }>;
    };
    expect(json.source).toBe("demo");
    expect(json.matches.length).toBeGreaterThan(0);
    for (const m of json.matches) {
      expect(m.url).toMatch(/\.example\.com/i);
    }
  });
});
