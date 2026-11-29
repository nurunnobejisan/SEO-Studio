import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createKeywordReportDoc, type KeywordDocInput } from "@/lib/google";
import type { Property } from "@/lib/types";

const LEAKED_ID = "1TIGp2n1UAfz_UKGyJl4ZK-jdcITxsjO6EgqRvy1CVSw";
const root = resolve(__dirname, "..");
const originalTemplateA = process.env.GOOGLE_TEMPLATE_DOC_ID_A;
const originalCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_B64;

afterEach(() => {
  if (originalTemplateA === undefined) delete process.env.GOOGLE_TEMPLATE_DOC_ID_A;
  else process.env.GOOGLE_TEMPLATE_DOC_ID_A = originalTemplateA;
  if (originalCredentials === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_B64;
  else process.env.GOOGLE_SERVICE_ACCOUNT_B64 = originalCredentials;
});

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx|js|jsx|json|css|html|md)$/.test(full)) out.push(full);
  }
  return out;
}

describe("no hard-coded Google Doc id", () => {
  it("never appears in src/, chrome-extension/ or .env.example", () => {
    const files = [
      ...sourceFiles(join(root, "src")),
      ...sourceFiles(join(root, "chrome-extension")),
      join(root, ".env.example"),
    ];
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) {
      expect(readFileSync(file, "utf8"), file).not.toContain(LEAKED_ID);
    }
  });

  it("leaves both template env vars empty in .env.example", () => {
    const env = readFileSync(join(root, ".env.example"), "utf8");
    for (const name of ["GOOGLE_TEMPLATE_DOC_ID_A", "GOOGLE_HILTON_TEMPLATE_DOC_ID"]) {
      expect(env, name).toMatch(new RegExp(`^${name}=$`, "m"));
    }
  });

  it("throws a clear error when Format A has no configured template", async () => {
    delete process.env.GOOGLE_TEMPLATE_DOC_ID_A;
    delete process.env.GOOGLE_SERVICE_ACCOUNT_B64;
    const property = { name: "Curtis Denver", templateDocUrl: "" } as Property;
    const input = { property, pages: [], template: "A", matrix: [], pool: [], rationales: [] } as KeywordDocInput;

    await expect(createKeywordReportDoc(input)).rejects.toThrow(
      "Set GOOGLE_TEMPLATE_DOC_ID_A",
    );
  });
});
