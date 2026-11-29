import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Studio from "../src/components/Studio";
import { ContentStudio } from "../src/components/ContentStudio";
import { DEFAULT_PACK_ID, getPackMeta } from "../src/packs/catalog";
import type { MatrixRow, Property } from "../src/lib/types";

const property: Property = {
  name: "Test Property",
  url: "https://example.com",
  brand: "Test Brand",
  city: "Denver",
  state: "CO",
  notes: "",
  petFriendly: true,
  rationaleStyle: "catbird",
  templateDocUrl: "",
  allowedLocations: [],
  excludedLocations: [],
};

const approvedMatrix: MatrixRow[] = [
  {
    pageId: "home",
    path: "/",
    title: "Home",
    primary: { id: "k1", keyword: "denver hotel", volume: 100, kd: 20 },
    secondary: { id: "k2", keyword: "downtown denver stay", volume: 50, kd: 10 },
    status: "approved",
    alternatives: [],
    exceptionCandidate: null,
    flags: [],
  },
];

describe("Content Studio prerequisites and copy", () => {
  it("does not mount a blank step 4 on fresh mount and starts at first incomplete step", () => {
    const html = renderToStaticMarkup(
      createElement(Studio, { initialStep: 4, initialProperty: { name: "X", city: "Denver", state: "CO" } }),
    );
    expect(html).toContain("Content Studio prerequisites are incomplete");
    expect(html).toContain("Complete Step 1 first");
    expect(html).toContain('aria-current="step"');
    // Step 1 should be active (first incomplete because no keyword source/matrix)
    expect(html).toMatch(/aria-current="step"[^>]*>[\s\S]*?<span[^>]*>1<\/span>/);
    // Should not render ContentStudio step-4 panel
    expect(html).not.toContain("Generate Draft Copy");
  });

  it("disabled steps have tooltip/visible reasons", () => {
    const html = renderToStaticMarkup(createElement(Studio, { initialStep: 4 }));
    expect(html).toContain("Complete Step 1 first");
    // disabled buttons should carry reason in aria-label
    expect(html).toContain("Step 4: Content Studio.");
    expect(html).toContain("Step 3: 78-KW Pool &amp; Matrix.");
    expect(html).toContain("disabled");
  });

  it("ContentStudio has no hardcoded Hilton brand copy in generic UI and shows pack name", () => {
    const pack = getPackMeta(DEFAULT_PACK_ID);
    const html = renderToStaticMarkup(
      createElement(ContentStudio, {
        property,
        onPropertyChange: () => {},
        matrix: approvedMatrix,
        runId: null,
      }),
    );
    expect(html).not.toContain("Hilton SEO/GEO Content Studio");
    expect(html).not.toContain("Hilton character/USP QA");
    expect(html).not.toContain("Generate Hilton Copy &amp; Google Doc");
    expect(html).not.toContain("Hilton Google Doc ready");
    expect(html).not.toContain("Open Hilton Google Doc");
    expect(html).toContain("Generate Draft Copy");
    expect(html).toContain("diff-marked local copy");
    expect(html).toContain("Hotel &amp; Hospitality");
    expect(html).toContain("Active pack:");
  });

  it("ContentStudio has accessible labels and status region", () => {
    const html = renderToStaticMarkup(
      createElement(ContentStudio, {
        property,
        onPropertyChange: () => {},
        matrix: approvedMatrix,
        runId: null,
      }),
    );
    expect(html).toContain('for="content-studio-brand"');
    expect(html).toContain('for="content-studio-usp1"');
    expect(html).toContain('for="content-studio-notes"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });
});
