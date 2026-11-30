import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function read(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("D7 GEO self-hosted UI", () => {
  it("removes VisibilitySuite connect framing and estimated citation share", () => {
    const overview = read("src/components/pages/GeoOverviewClient.tsx");
    const visibility = read("src/components/pages/GeoVisibilityClient.tsx");

    expect(overview).not.toContain("VisibilitySuite: Not connected");
    expect(overview).not.toContain("Connect");
    expect(visibility).not.toContain("VisibilitySuite: Not connected");
    expect(visibility).not.toContain("Connect VisibilitySuite");

    expect(overview).not.toMatch(/estimated\s+citation\s+share/i);
    expect(visibility).not.toMatch(/estimated\s+citation\s+share/i);
    expect(overview).not.toMatch(/estimated citation/i);
    expect(visibility).not.toContain("citation share estimate");
  });

  it("uses on-page readiness framing and imported-only citation labeling", () => {
    const overview = read("src/components/pages/GeoOverviewClient.tsx");
    const visibility = read("src/components/pages/GeoVisibilityClient.tsx");

    expect(overview).toContain("On-page GEO readiness");
    expect(overview).toContain("Imported citations only");
    expect(overview).toContain("No citation data imported");
    expect(overview).toContain("unavailable");
    expect(overview).toContain("ProvenanceBadge");

    expect(visibility).toContain("Imported GEO Citations");
    expect(visibility).toContain("SEO Studio does not estimate or fabricate citation share");
  });

  it("ProvenanceBadge supports required statuses", () => {
    const badge = read("src/components/data/ProvenanceBadge.tsx");
    expect(badge).toContain('"measured"');
    expect(badge).toContain('"estimated"');
    expect(badge).toContain('"imported"');
    expect(badge).toContain('"unavailable"');
  });
});
