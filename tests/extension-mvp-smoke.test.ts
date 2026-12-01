import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

describe("issue #25 — unpacked MV3 MVP smoke check", () => {
  it("runs the source smoke check with no build artifacts or network", () => {
    const output = execFileSync(process.execPath, ["scripts/smoke-extension.mjs"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(output).toContain("manifest_version is 3");
    expect(output).toContain("popup sends EXTRACT_PAGE_DATA and opens the side panel");
    expect(output).toContain("side panel keeps all eight tab labels");
    expect(output).toContain("content script extracts JSON-LD");
    expect(output).toContain("background service worker bridges side-panel and content messaging");
    expect(output).toContain("All source smoke checks passed");
  });

  it("keeps the three MVP signals and every existing panel/message name", () => {
    const popup = read("chrome-extension/src/popup/PopupApp.tsx");
    const sidePanel = read("chrome-extension/src/sidepanel/SidePanelApp.tsx");
    const content = read("chrome-extension/src/content/index.ts");
    const background = read("chrome-extension/src/background/index.ts");
    const geo = read("chrome-extension/src/components/GeoVisibilityCard.tsx");

    // 1. On-page SEO signals come from the live DOM through the existing message.
    for (const source of [popup, sidePanel, content, background]) {
      expect(source).toContain("EXTRACT_PAGE_DATA");
    }
    expect(popup).toContain("Meta Description Pixel Meter");

    // 2. Structured-data snapshot: JSON-LD extraction is still wired to the panel.
    expect(content).toContain("application/ld+json");
    expect(sidePanel).toContain("pageData.schemas");

    // 3. AI-visibility hints: the GEO card is still mounted with provenance labels.
    expect(sidePanel).toContain("<GeoVisibilityCard");
    expect(geo).toContain("GEO · AI Visibility");
    expect(geo).toContain("unavailable");

    // Additive only: no tab or message was removed or renamed.
    for (const label of [
      "Overview",
      "Live Audit",
      "Compare",
      "Studio",
      "Dataset",
      "Overlays",
      "Batch",
      "Settings",
    ]) {
      expect(sidePanel).toContain(`>${label}<`);
    }
    expect(popup).toContain('"OPEN_SIDEPANEL"');
    expect(background).toContain('"OPEN_SIDEPANEL"');
  });

  it("documents the unpacked click-through and exposes the smoke script", () => {
    const docs = read("docs/README.md");
    expect(docs).toContain("Chrome extension MVP (unpacked)");
    for (const step of [
      "chrome://extensions",
      "Load unpacked",
      "chrome-extension/dist",
      "Open Full Side Panel Workspace",
      "Live Audit",
      "Console",
    ]) {
      expect(docs).toContain(step);
    }
    const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["extension:smoke"]).toBe("node scripts/smoke-extension.mjs");
  });
});
