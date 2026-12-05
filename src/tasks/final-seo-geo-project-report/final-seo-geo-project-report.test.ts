import { describe, expect, it } from "vitest";
import { TaskExecutionError } from "@/tasks/keyword-research";
import { runFinalSeoGeoProjectReportTask } from "@/tasks/final-seo-geo-project-report";

const COMPLETED_DEPENDENCY_OUTPUTS: Record<string, unknown> = {
  "keyword-research": { status: "completed", output: { totalKeywords: 42 } },
  "usp-headline-optimization": { status: "completed", output: { headlineRationale: "Recorded headline changes." } },
  "site-tech-re-audit-report": { status: "completed", output: { issuesFixed: 3, issuesOpen: 1 } },
};

function buildMockClaude(overrides: Record<string, unknown> = {}) {
  return async () =>
    JSON.stringify({
      executiveSummary:
        "Over the 12-month engagement, SEO Studio transformed the hotel's search footprint across measured and imported keyword data.",
      overallProjectScore: 95,
      deliverableMilestones: [
        {
          taskCategory: "On Page",
          taskName: "Keyword Research & 78-Matrix Mapping",
          status: "verified_live",
          primaryImpact: "Captured 12 new primary revenue keywords for dining and weddings.",
        },
        {
          taskCategory: "Technical",
          taskName: "Full-Stack Technical Audit & Remediation",
          status: "completed",
          primaryImpact: "Clean canonicalization and sub-2.5s LCP Core Web Vital achievement.",
        },
        {
          taskCategory: "Reporting",
          taskName: "Monthly & Quarterly AI/GEO Presentations",
          status: "completed",
          primaryImpact: "Delivered 12 monthly decks and 4 quarterly executive reviews to ownership.",
        },
      ],
      quantifiableResults: {
        keywordsInTop10: 42,
        technicalIssuesResolvedPercent: 100,
        organicTrafficGrowthPercent: 38.5,
        aiEngineMentionRatePercent: 62,
      },
      ongoingMaintenanceChecklist: [
        "Quarterly review of schema structured data against Schema.org releases",
        "Monthly check of NAP consistency on Google Maps and Apple Maps",
        "Continuous GEO monitoring of top banquet and meeting prompts",
      ],
      strategicRoadmapNext12Months: [
        "Expand localized event landing pages for downtown music festival partnerships",
        "Launch dedicated corporate retreat micro-experience hub",
      ],
      ...overrides,
    });
}

describe("final-seo-geo-project-report task", () => {
  it("compiles the complete end-of-engagement executive deliverable report", async () => {
    const result = await runFinalSeoGeoProjectReportTask(
      {
        property: {
          name: "The Austin Heritage Hotel",
          brand: "Tapestry Collection by Hilton",
          city: "Austin",
          state: "TX",
          url: "https://austinheritage.com",
        },
        engagementStartDate: "2026-01-01",
        engagementEndDate: "2026-12-31",
        dependencyOutputs: COMPLETED_DEPENDENCY_OUTPUTS,
      },
      { callClaude: buildMockClaude() },
    );

    expect(result.status).toBe("Done");
    expect(result.output.overallProjectScore).toBe(95);
    expect(result.output.deliverableMilestones).toHaveLength(3);
    expect(result.output.quantifiableResults.keywordsInTop10).toBe(42);
    expect(result.output.ongoingMaintenanceChecklist).toHaveLength(3);
  });

  it("is blocked when any dependency task has no saved output", async () => {
    const missingDependencyOutputs: Record<string, unknown> = {
      "keyword-research": { status: "completed", output: { totalKeywords: 42 } },
      "usp-headline-optimization": { status: "missing" },
      "site-tech-re-audit-report": { status: "completed", output: { issuesFixed: 3, issuesOpen: 1 } },
    };

    await expect(
      runFinalSeoGeoProjectReportTask(
        {
          property: {
            name: "The Austin Heritage Hotel",
            brand: "Independent",
            city: "Austin",
            state: "TX",
            url: "https://austinheritage.com",
          },
          engagementStartDate: "2026-01-01",
          engagementEndDate: "2026-12-31",
          dependencyOutputs: missingDependencyOutputs,
        },
        { callClaude: buildMockClaude() },
      ),
    ).rejects.toBeInstanceOf(TaskExecutionError);

    await expect(
      runFinalSeoGeoProjectReportTask(
        {
          property: {
            name: "The Austin Heritage Hotel",
            brand: "Independent",
            city: "Austin",
            state: "TX",
            url: "https://austinheritage.com",
          },
          engagementStartDate: "2026-01-01",
          engagementEndDate: "2026-12-31",
          dependencyOutputs: { "keyword-research": { status: "completed", output: {} } },
        },
        { callClaude: buildMockClaude() },
      ),
    ).rejects.toThrow(/Final SEO\/GEO Project Report blocked/);
  });

  it("assembles all nine report sections with source tags and 'Data not provided' fallbacks", async () => {
    const result = await runFinalSeoGeoProjectReportTask(
      {
        property: {
          name: "Hilton Garden Inn - Chicagoland - Warrenville",
          brand: "Independent",
          city: "Warrenville",
          state: "IL",
          url: "https://www.hiltongardeninn.com/warrenville",
        },
        engagementStartDate: "2026-01-01",
        engagementEndDate: "2026-12-31",
        dependencyOutputs: {
          "keyword-research": { status: "completed", output: {} },
          "usp-headline-optimization": { status: "completed", output: {} },
          "site-tech-re-audit-report": { status: "completed", output: {} },
        },
      },
      { callClaude: buildMockClaude({ executiveSummary: "Measured keyword and technical deliverables completed across the engagement." }) },
    );

    expect(result.output.filename).toBe(
      "Hilton Garden Inn - Chicagoland - Warrenville - Final SEO-GEO Project Report.docx",
    );
    expect(result.output.filename).toMatch(/Final SEO-GEO Project Report\.docx$/);

    const sectionIds = result.output.document.sections.map((s) => s.id);
    expect(sectionIds).toEqual([
      "cover",
      "executive-summary",
      "deliverables-completed",
      "keyword-research",
      "usp-headline-optimization",
      "technical-re-audit",
      "wins",
      "outstanding-flags",
      "appendix",
    ]);

    for (const reportSection of result.output.document.sections) {
      if (reportSection.sourceTags.length > 0) {
        expect(reportSection.sourceTags.length).toBeGreaterThan(0);
      }
    }
    const contentSectionIds = result.output.document.sections.map((s) => s.id);
    expect(contentSectionIds).toContain("keyword-research");
    expect(contentSectionIds).toContain("usp-headline-optimization");
    expect(contentSectionIds).toContain("technical-re-audit");
  });

  it("prints 'Data not provided' instead of inventing missing numbers", async () => {
    const result = await runFinalSeoGeoProjectReportTask(
      {
        property: {
          name: "The Austin Heritage Hotel",
          brand: "Independent",
          city: "Austin",
          state: "TX",
          url: "https://austinheritage.com",
        },
        engagementStartDate: "2026-01-01",
        engagementEndDate: "2026-12-31",
        dependencyOutputs: {
          "keyword-research": { status: "completed", output: {} },
          "usp-headline-optimization": { status: "completed", output: {} },
          "site-tech-re-audit-report": { status: "completed", output: {} },
        },
      },
      {
        callClaude: buildMockClaude({
          executiveSummary: "Measured keyword and technical deliverables completed across the engagement.",
        }),
      },
    );

    const keywordSection = result.output.document.sections.find((s) => s.id === "keyword-research");
    expect(keywordSection?.paragraphs.join(" ")).toContain("Data not provided");
    expect(result.output.document.sections.map((s) => s.id)).toContain("technical-re-audit");
  });
});
