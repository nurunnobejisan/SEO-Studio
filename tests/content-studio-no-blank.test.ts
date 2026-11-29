import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Studio from "@/components/Studio";
import { matrixRowsFor } from "@/lib/keyword-deliverable";

const studioProps = vi.hoisted(() => ({
  last: { initialStep: 0 } as { initialStep: number },
}));
const workspace = vi.hoisted(() => ({ property: { name: "", url: "" } }));

vi.mock("next/dynamic", async () => {
  const React = await import("react");
  return {
    default: () => (props: { initialStep: number }) => {
      studioProps.last = props;
      return React.createElement("div", { "data-testid": "studio", "data-step": props.initialStep });
    },
  };
});

vi.mock("@/components/shell/WorkspaceContext", () => ({
  useWorkspace: () => ({ activeProperty: workspace.property, refreshRuns: async () => {} }),
}));

const springhill = { name: "SpringHill Suites Panama City Beach", url: "https://www.marriott.com/" };
const curtis = { name: "Curtis Denver", url: "https://curtisdenver.example/" };

describe("Content Studio never renders blank", () => {
  it("shows a matrix-required callout on step 4 without a matrix", () => {
    const html = renderToStaticMarkup(createElement(Studio, { initialStep: 4 }));
    expect(html).toContain("Content Studio needs a keyword matrix first");
    expect(html).toContain("Open Keyword Matrix");
    expect(html).not.toContain("USP #1");
  });

  it("shows the editor on step 4 with a trained matrix", () => {
    const html = renderToStaticMarkup(
      createElement(Studio, { initialStep: 4, initialMatrix: matrixRowsFor(springhill) }),
    );
    expect(html).not.toContain("Content Studio needs a keyword matrix first");
    expect(html).toContain("4. Hilton SEO/GEO Content Studio");
    expect(html).toContain("USP #1");
  });

  it("step 3 also renders guidance when no matrix is loaded", () => {
    const html = renderToStaticMarkup(createElement(Studio, { initialStep: 3 }));
    expect(html).toContain("No keyword matrix is loaded yet");
  });

  it("/content opens on step 4 only for a property that has a matrix", async () => {
    const { ContentStudioClient } = await import("@/components/pages/ContentStudioClient");

    workspace.property = curtis;
    renderToStaticMarkup(createElement(ContentStudioClient as () => ReactElement));
    expect(studioProps.last.initialStep).toBe(1);

    workspace.property = springhill;
    renderToStaticMarkup(createElement(ContentStudioClient as () => ReactElement));
    expect(studioProps.last.initialStep).toBe(4);
  });
});
