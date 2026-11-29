import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SeoVisibilityReportModal } from "@/components/SeoVisibilityReportModal";
import { detectBrandHosted } from "@/lib/seo-visibility";

vi.mock("@/lib/download-manager", () => ({ downloadBlobWithCountdown: vi.fn() }));
vi.mock("@/components/shell/WorkspaceContext", () => ({
  useWorkspace: () => ({
    activeProperty: { name: "", city: "", state: "", brand: "", url: "" },
    refreshRuns: async () => {},
  }),
}));

function render(url: string, name: string) {
  return renderToStaticMarkup(
    createElement(SeoVisibilityReportModal, {
      defaultProperty: { name, url },
      onClose: () => {},
      onCompleted: () => {},
    }),
  );
}

describe("Auto-Detect explanation and result", () => {
  it("uses an accessible radiogroup with an explanation", () => {
    const html = render("https://thenines.com/", "The Nines");
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain(
      "Auto-Detect: keeps slide 5 when the property has its own vanity site (not a brand-hosted page)",
    );
  });

  it("shows the detected mode next to the toggle", () => {
    expect(render("https://thenines.com/", "The Nines")).toContain("Detected: vanity site");
    expect(
      render("https://www.marriott.com/en-us/hotels/pfnsh-springhill-suites-panama-city-beach/overview", "SpringHill Suites Panama City Beach"),
    ).toContain("Detected: brand-hosted");
  });

  it("mirrors the Python domain and chain-name detection", () => {
    expect(detectBrandHosted({ url: "https://www.hilton.com/en/hotels/" })).toBe(true);
    expect(detectBrandHosted({ url: "https://thenines.com/" })).toBe(false);
    expect(detectBrandHosted({ name: "SpringHill Suites Panama City Beach" })).toBe(true);
    expect(detectBrandHosted({ name: "The Nines, a preferred hotel" })).toBe(false);
  });
});
