/** Static render guard for the v4 Operator page (no client data, no tenant state). */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OperatorV4Console } from "../src/components/OperatorV4Console";

describe("WS1 PR 1d — Operator Loop page", () => {
  it("renders an empty, tenant-neutral console before the scoped API loads", () => {
    const html = renderToStaticMarkup(createElement(OperatorV4Console));
    expect(html).toContain("Operator Loop");
    expect(html).toContain("Schedules");
    expect(html).toContain("Proposals awaiting review");
    expect(html).toContain("Approval digest");
    expect(html).toContain("Human approval is the default");
    // No property rows are baked into the rendered page; they arrive from the
    // tenant-scoped API after hydration.
    expect(html).not.toContain("aaaaaaaa-aaaa");
    expect(html).not.toContain("bbbbbbbb-bbbb");
  });

  it("never renders an autopilot-on default", () => {
    const html = renderToStaticMarkup(createElement(OperatorV4Console));
    expect(html).toContain("autopilot stays off unless explicitly");
  });
});
