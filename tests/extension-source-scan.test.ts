import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * WP8 follow-up (D-047) — static guard against reintroducing direct model
 * calls in the extension. Unit tests cover behaviour; this scan covers the
 * regression they cannot see: a new fetch path added to a different function.
 */

const ROOT = path.resolve(process.cwd(), "chrome-extension", "src", "engine");

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function source(name: string): string {
  return readFileSync(path.join(ROOT, name), "utf8");
}

/** Remove block/line comments so documentation about old paths is not a hit. */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

const FORBIDDEN_MODEL_TARGETS = [
  "generativelanguage.googleapis.com",
  "api.openai.com",
  "x-goog-api-key",
  "AIza",
  "/chat/completions",
  "SERVE_API_KEY",
  "CUSTOM_MODEL_ENDPOINT",
];

const ALL_ENGINE_FILES = sourceFiles(ROOT);

describe("WP8 — extension inference source scan (D-047)", () => {
  it("finds the inference engine files it claims to scan", () => {
    expect(ALL_ENGINE_FILES.length).toBeGreaterThanOrEqual(2);
    expect(ALL_ENGINE_FILES.map((f) => path.basename(f))).toContain("model-proxy.ts");
  });

  it("contains no direct model endpoint or credential literals", () => {
    for (const file of ALL_ENGINE_FILES) {
      const text = withoutComments(readFileSync(file, "utf8"));
      for (const target of FORBIDDEN_MODEL_TARGETS) {
        expect(text, `${path.basename(file)} must not reference ${target}`).not.toContain(target);
      }
    }
  });

  it("never issues a direct fetch from the legacy custom-model client", () => {
    const text = withoutComments(source("custom-model-client.ts"));
    const calls = text.match(/\b(?:await\s+)?(?:fetch|fetchFn)\s*\(/g) ?? [];
    expect(calls).toEqual([]);
  });

  it("sends every tuned inference call through the app backend route only", () => {
    const text = withoutComments(source("model-proxy.ts"));
    const calls = text.match(/\bfetchFn\s*\(/g) ?? [];
    expect(calls).toHaveLength(1);
    expect(text).toContain("${origin}/api/extension/infer");
    expect(text).toContain("Authorization: `Bearer ${options.apiToken.trim()}`");
    expect(text).not.toContain("config.apiKey");
    expect(text).not.toContain("config.endpointId");
  });
});
