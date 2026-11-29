import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { KeywordsPageClient } from "@/components/pages/KeywordsPageClient";
import { findDeliverable, normalize } from "@/lib/keyword-deliverable";

const state = vi.hoisted(() => ({
  property: { name: "Curtis Denver", url: "https://www.curtisdenverhotel.com/" } as {
    name?: string;
    url?: string;
  },
}));

vi.mock("@/components/shell/WorkspaceContext", () => ({
  useWorkspace: () => ({ activeProperty: state.property, refreshRuns: async () => {} }),
}));

function render() {
  return renderToStaticMarkup(createElement(KeywordsPageClient));
}

describe("keyword deliverable matching", () => {
  it("normalizes management tags and matches exact names or hosts", () => {
    expect(normalize("The Coachman Hotel (Sage)")).toBe("the coachman hotel");
    expect(findDeliverable({ name: "Curtis Denver", url: "https://curtisdenver.example/" })).toBeNull();
    expect(findDeliverable({ name: "SpringHill Suites Panama City Beach" })?.id).toBe(
      "springhill-panama-city-beach",
    );
    expect(
      findDeliverable({
        name: "Different name",
        url: "https://www.marriott.com/en-us/hotels/pfnsh-springhill-suites-panama-city-beach-beachfront/overview",
      })?.id,
    ).toBe("springhill-panama-city-beach");
    expect(findDeliverable({ name: "", url: "not a url" })).toBeNull();
  });

  it("never falls back to another client when the property changes", () => {
    state.property = { name: "Curtis Denver", url: "https://curtisdenver.example/" };
    const curtis = render();
    expect(curtis).toContain("No keyword research yet for Curtis Denver");
    expect(curtis).not.toContain("Strategy score");

    state.property = { name: "SpringHill Suites Panama City Beach", url: "https://www.marriott.com/" };
    const springhill = render();
    expect(springhill).not.toContain("No keyword research yet");
    expect(springhill).toContain("Strategy score");
    expect(springhill).toContain("hotels beach panama city");
    expect(curtis).not.toContain("hotels beach panama city");
  });
});

describe("Keyword Research page", () => {
  it("shows an explicit empty state with build and sample actions", () => {
    state.property = { name: "Curtis Denver", url: "https://www.curtisdenverhotel.com/" };
    const html = render();
    expect(html).toContain("No keyword research yet for Curtis Denver");
    expect(html).toContain("Build it in Keyword Matrix");
    expect(html).toContain("View a sample deliverable");
    expect(html).not.toContain("Strategy score");
  });

  it("shows the matched property's matrix", () => {
    state.property = { name: "SpringHill Suites Panama City Beach", url: "https://www.marriott.com/" };
    const html = render();
    expect(html).not.toContain("No keyword research yet");
    expect(html).toContain("Strategy score");
    expect(html).toContain("SpringHill Suites Panama City Beach");
  });
});
