import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyToClipboard } from "@/lib/clipboard";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("copyToClipboard", () => {
  it("returns true only after a successful write", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyToClipboard("a\tb")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("a\tb");
  });

  it("returns false when the browser denies or rejects the write", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    expect(await copyToClipboard("tsv")).toBe(false);
  });

  it("returns false when the Clipboard API is unavailable", async () => {
    vi.stubGlobal("navigator", {});
    expect(await copyToClipboard("tsv")).toBe(false);
  });
});

describe("component call sites", () => {
  it("never fires an unguarded clipboard write that could report false success", () => {
    const root = path.join(process.cwd(), "src/components");
    const offenders: string[] = [];
    const visit = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) visit(file);
        else if (/\.tsx?$/.test(name) && readFileSync(file, "utf8").includes("navigator.clipboard.writeText")) {
          offenders.push(path.relative(process.cwd(), file));
        }
      }
    };
    visit(root);
    expect(offenders).toEqual([]);
  });
});
