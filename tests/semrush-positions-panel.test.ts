/** Rendering guards for the Semrush Organic Positions upload panel. */

import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SemrushPositionsPanel } from "@/components/pages/SemrushPositionsPanel";

describe("SemrushPositionsPanel", () => {
  it("renders the upload dropzone and the property-based final filename", () => {
    const html = renderToStaticMarkup(
      createElement(SemrushPositionsPanel, { propertyName: "Grand Hotel Palm Beach" }),
    );

    expect(html).toContain('data-testid="semrush-positions-panel"');
    expect(html).toContain('type="file"');
    expect(html).toContain(".xlsx,.xls,.csv,.tsv");
    expect(html).toContain("Grand Hotel Palm Beach - Organic Positions.xlsx");
    expect(html).toContain("Keyword, Position, Search Volume, Keyword Difficulty, CPC and URL");
    expect(html).not.toContain("Property required");
  });

  it("blocks conversion messaging until a property is selected", () => {
    const html = renderToStaticMarkup(
      createElement(SemrushPositionsPanel, { propertyName: "   " }),
    );

    expect(html).toContain("Property required");
    expect(html).toContain("Pick a property first");
    expect(html).toContain("Property - Organic Positions.xlsx");
  });

  it("labels the file input for keyboard and screen-reader users", () => {
    const html = renderToStaticMarkup(
      createElement(SemrushPositionsPanel, { propertyName: "Grand Hotel Palm Beach" }),
    );
    expect(html).toContain('for="semrush-positions-upload"');
    expect(html).toContain('id="semrush-positions-upload"');
    expect(html).toContain('aria-label="Semrush Organic Positions export"');
  });
});
