/** Rendering + a11y guards for the Final SEO/GEO Project Report 5-step flow. */

import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FINAL_REPORT_STEPS,
  FinalReportStepper,
  type FinalReportStep,
} from "@/components/pages/FinalReportStepper";

function render(steps?: FinalReportStep[], activeStepId?: string): string {
  return renderToStaticMarkup(
    createElement(FinalReportStepper, { steps, activeStepId }),
  );
}

describe("FinalReportStepper", () => {
  it("renders one config array with Step 1 ready and Steps 2–5 coming soon", () => {
    expect(FINAL_REPORT_STEPS).toHaveLength(5);
    expect(FINAL_REPORT_STEPS[0]).toEqual({
      id: "compile-deliverables",
      title: "Compile deliverables",
      status: "ready",
    });
    expect(FINAL_REPORT_STEPS.slice(1).every((step) => step.status === "coming-soon")).toBe(true);
    expect(FINAL_REPORT_STEPS.map((step) => step.title)).toEqual([
      "Compile deliverables",
      "Wins and results summary",
      "Visual deck / PDF",
      "Review and approval",
      "Client handoff",
    ]);

    const html = render();
    expect(html).toContain('data-testid="final-report-stepper"');
    expect(html).toContain('aria-label="Final SEO/GEO Project Report steps"');
    for (const step of FINAL_REPORT_STEPS) {
      expect(html).toContain(step.title);
    }
    expect(html).toContain("Coming soon");
  });

  it("marks the ready step as the current step for assistive tech", () => {
    const html = render(undefined, "compile-deliverables");
    expect(html).toContain('aria-current="step"');
    expect((html.match(/aria-current="step"/g) ?? []).length).toBe(1);
  });

  it("renders coming-soon steps as disabled and out of the tab order", () => {
    const html = render();
    expect((html.match(/aria-disabled="true"/g) ?? []).length).toBe(4);
    expect((html.match(/tabindex="-1"/g) ?? []).length).toBe(4);
    // Disabled buttons still render their label so the flow reads end to end.
    for (const step of FINAL_REPORT_STEPS.slice(1)) {
      expect(html).toContain(step.title);
    }
  });

  it("keeps exactly one enabled step button", () => {
    const html = render();
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    const enabled = buttons.filter((tag) => !tag.includes('disabled=""') && !tag.includes("disabled="));
    expect(enabled).toHaveLength(1);
    expect(enabled[0]).toContain('aria-current="step"');
  });
});
