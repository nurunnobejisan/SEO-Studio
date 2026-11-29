import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function read(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("D6 reports gates and self-hosted deliverables", () => {
  it("disables generate until audit exists and shows required empty/error patterns", () => {
    const gallery = read("src/components/pages/ReportsGalleryClient.tsx");
    expect(gallery).toContain("useWorkspace");
    expect(gallery).toContain("auditReport");
    expect(gallery).toContain("Generate");
    expect(gallery).toContain("disabled");
    expect(gallery).toContain("Run a website audit before generating deliverables");
    expect(gallery).toContain("EmptyState");
    expect(gallery).toContain("InlineAlert");
    expect(gallery).toContain("No report runs yet");
  });

  it("removes Google Slides baseline self-hosted clone framing", () => {
    const gallery = read("src/components/pages/ReportsGalleryClient.tsx");
    const typeClient = read("src/components/pages/ReportTypeClient.tsx");
    const baseline = read("src/components/SeoBaselineModal.tsx");

    expect(gallery).not.toContain("Google Slides Baseline");
    expect(gallery).not.toContain("Automated Google Slides baseline presentation synced to your workspace.");
    expect(typeClient).not.toContain("Google Slides Baseline");
    expect(typeClient).not.toContain("Open Cloned Google Slides Deck");
    expect(baseline).not.toContain("Open Cloned Google Slides Deck");
    expect(baseline).not.toContain("Google Slides Template URL or ID");
    expect(baseline).toContain("Download PPTX");
  });
});
