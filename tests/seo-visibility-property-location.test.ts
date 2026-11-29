import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SlideDeckPreview } from "@/components/SlideDeckPreview";
import { useWorkspace, type ActiveProperty } from "@/components/shell/WorkspaceContext";

const state = vi.hoisted(() => ({
  activeProperty: { name: "Curtis Denver", city: "Denver", state: "CO" } as ActiveProperty,
}));

vi.mock("@/components/shell/WorkspaceContext", () => ({
  useWorkspace: () => ({ activeProperty: state.activeProperty, refreshRuns: async () => {} }),
}));

function CoverWithWorkspaceProperty() {
  const { activeProperty } = useWorkspace();
  return createElement(SlideDeckPreview, {
    propertyName: activeProperty.name,
    propertyCity: activeProperty.city,
    propertyState: activeProperty.state,
  });
}

describe("Live Slide Preview location", () => {
  it("renders the active property's city and state on the cover", () => {
    const html = renderToStaticMarkup(createElement(CoverWithWorkspaceProperty));
    expect(html).toContain("Curtis Denver");
    expect(html).toContain("Denver, CO");
    expect(html).not.toContain("Property location not set");
  });

  it("passes workspace location from the visibility modal", () => {
    const source = readFileSync(
      resolve(__dirname, "../src/components/SeoVisibilityReportModal.tsx"),
      "utf8",
    );
    expect(source).toContain("const { activeProperty } = useWorkspace();");
    expect(source).toContain("propertyCity={activeProperty.city}");
    expect(source).toContain("propertyState={activeProperty.state}");
    expect(source).toContain("propertyName={summary?.property_name || activeProperty.name || defaultProperty?.name}");
  });
});
