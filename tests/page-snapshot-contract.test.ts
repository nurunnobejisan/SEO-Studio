import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PageSnapshotSchema } from "../rules/schema.ts";

interface PageSnapshotJsonSchema {
  $schema: string;
  type: string;
  additionalProperties: boolean;
  required: string[];
  properties: Record<string, unknown>;
}

const contract = JSON.parse(
  readFileSync(new URL("../contracts/page-snapshot.schema.json", import.meta.url), "utf8"),
) as PageSnapshotJsonSchema;
const fixture: unknown = JSON.parse(
  readFileSync(new URL("../contracts/fixtures/page-snapshot.sample.json", import.meta.url), "utf8"),
);

describe("PageSnapshot shared contract", () => {
  it("uses JSON Schema Draft 2020-12 and matches the TypeScript Zod field set", () => {
    expect(contract.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(contract.type).toBe("object");
    expect(contract.additionalProperties).toBe(false);
    expect(Object.keys(contract.properties).sort()).toEqual(Object.keys(PageSnapshotSchema.shape).sort());
    expect(contract.required.sort()).toEqual([
      "url",
      "hostname",
      "title",
      "metaDescription",
      "canonical",
      "metaRobots",
      "language",
      "headings",
      "images",
      "links",
      "wordCount",
      "textContent",
      "jsonLd",
      "scriptSrcs",
      "openGraph",
      "twitter",
      "hasViewport",
      "reservationWidgets",
    ].sort());
  });

  it("accepts the shared fixture and rejects malformed or undeclared top-level data", () => {
    expect(PageSnapshotSchema.safeParse(fixture).success).toBe(true);
    expect(
      PageSnapshotSchema.safeParse({
        ...(fixture as Record<string, unknown>),
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      PageSnapshotSchema.safeParse({
        ...(fixture as Record<string, unknown>),
        headings: [{ level: 7, text: "invalid" }],
      }).success,
    ).toBe(false);
  });
});
