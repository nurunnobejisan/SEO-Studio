import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { commandFilter } from "@/lib/command-filter";
import { TASKS_CONFIG } from "@/tasks/tasks.config";

const root = resolve(__dirname, "..");

describe("command palette whole-word prefix filter", () => {
  it("does not match a route by subsequence", () => {
    expect(commandFilter("System Architecture Technical multi-tier pipeline specs", "curtis")).toBe(0);
    expect(commandFilter("Reports & Deliverables Pitch Deck, Visibility PPTX, Memo, Email", "curtis")).toBe(0);
  });

  it("matches property items with Curtis", () => {
    expect(commandFilter("property Curtis Denver Colorado Sage", "curtis")).toBeGreaterThan(0);
    expect(commandFilter("property The Curtis Denver Colorado", "Curtis")).toBeGreaterThan(0);
  });

  it("matches audit routes, not unrelated routes or tasks", () => {
    const auditRoute = "Audit Overview Technical, content, and schema audit metrics";
    expect(commandFilter(auditRoute, "audit")).toBeGreaterThan(0);
    expect(commandFilter("Dashboard Property health, issues, and recent runs", "audit")).toBe(0);
    expect(commandFilter("Content Studio On-page copy editor and brand validator", "audit")).toBe(0);
    for (const task of TASKS_CONFIG) {
      if (/audit/i.test(task.name)) {
        expect(commandFilter(`task ${task.name} ${task.section}`, "audit")).toBeGreaterThan(0);
      }
    }
  });

  it("wires the custom filter into the palette", () => {
    const palette = readFileSync(
      join(root, "src/components/shell/AppCommandPalette.tsx"),
      "utf8",
    );
    expect(palette).toContain("filter={commandFilter}");
    const ui = readFileSync(join(root, "src/components/ui/command.tsx"), "utf8");
    expect(ui).toContain("filter={filter}");
  });
});
