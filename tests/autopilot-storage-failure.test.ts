import { describe, expect, it } from "vitest";
import {
  crawlMaxIterations,
  pipelinePercent,
  stepsAfterCrawlFailure,
  type StepState,
} from "@/components/AutoPilotModal";

const initialSteps: StepState[] = [
  { id: "site-crawl", label: "1. Site Crawl", status: "running", detail: "Starting crawl..." },
  { id: "technical-audit", label: "2. Technical SEO Audit", status: "idle" },
  { id: "image-optimization", label: "4. Image & Alt Text Optimization", status: "idle" },
];

describe("AutoPilotModal pipeline honesty", () => {
  it("a failing crawl puts step 1 into error state and leaves dependent steps idle", () => {
    const steps = stepsAfterCrawlFailure(
      initialSteps,
      "Durable storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
    expect(steps[0]).toMatchObject({
      id: "site-crawl",
      status: "error",
      detail: "Durable storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    });
    expect(steps.slice(1).every((s) => s.status === "idle")).toBe(true);
  });

  it("caps the crawl loop so it can never stay running forever", () => {
    expect(crawlMaxIterations(50, 10)).toBe(10);
    expect(crawlMaxIterations(1, 0)).toBe(6);
  });

  it("counts terminal steps as finished but never counts idle or running steps", () => {
    const steps: StepState[] = [
      { id: "site-crawl", label: "crawl", status: "error" },
      { id: "technical-audit", label: "audit", status: "idle" },
      { id: "image-optimization", label: "images", status: "skipped" },
      { id: "schema-markup", label: "schema", status: "running" },
    ];
    expect(pipelinePercent(steps, new Set(["site-crawl", "technical-audit", "image-optimization", "schema-markup"]))).toBe(
      50,
    );
  });
});
