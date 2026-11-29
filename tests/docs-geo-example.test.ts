import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateLlmsTxt } from "../rules/geo/llms-txt";

const docs = readFileSync(new URL("../docs/README.md", import.meta.url), "utf8");
const section = docs.split("## Worked example: what an llms.txt check reports")[1];
if (!section) throw new Error("docs/README.md is missing the worked llms.txt example");
const match = section.match(/```md\n([\s\S]*?)\n```/);
if (!match?.[1]) throw new Error("docs/README.md worked example has no Markdown sample");
const sample = `${match[1]}\n`;

describe("worked llms.txt example in docs/README.md", () => {
  it("uses the invented example domain and makes no traffic or citation claims", () => {
    expect(section).toContain("www.example.com");
    expect(section).toContain("invented example");
    expect(section).toContain("not traffic, rankings or AI citations");
  });

  it("reports the documented 102 bytes, score 86 and status present", () => {
    const report = validateLlmsTxt({ url: "https://www.example.com/llms.txt", statusCode: 200, text: sample });
    expect(Buffer.byteLength(sample, "utf8")).toBe(102);
    expect(report.provenance).toBe("measured");
    expect(report.httpStatus).toBe(200);
    expect(report.score).toBe(86);
    expect(report.status).toBe("present");
    expect(report.parsed).toMatchObject({ title: "Example Co", sectionCount: 1, linkCount: 1, bytes: 102 });
  });

  it("fails only the blockquote summary check, as the prose states", () => {
    const report = validateLlmsTxt({ url: "https://www.example.com/llms.txt", statusCode: 200, text: sample });
    expect(report.checks.filter((check) => !check.pass).map((check) => check.id)).toEqual(["summary"]);
    expect(report.checks.find((check) => check.id === "summary")?.detail).toBe("No '> summary' line found");
    expect(section).toContain("Changing it to `> We sell example things.` makes that check");
  });

  it("documents the missing-file case exactly as the validator reports it", () => {
    const absent = validateLlmsTxt({ url: "https://www.example.com/llms.txt", statusCode: 404 });
    expect(absent.status).toBe("absent");
    expect(absent.score).toBe(0);
    expect(section).toContain("geo-llms-txt-missing");
  });
});
