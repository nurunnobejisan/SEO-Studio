/**
 * Final SEO/GEO Project Report — document content assembly.
 *
 * Pure assembly of the end-of-engagement report content from the saved
 * dependency task outputs. Nothing here invents numbers: missing data renders
 * as "Data not provided", and every claim carries a source tag such as
 * `[keyword-research]`.
 */

import type { FinalSeoGeoProjectReportDraft, FinalSeoGeoProjectReportInput } from "./schema";

export const FINAL_PROJECT_REPORT_SOURCE_KEYWORD_RESEARCH = "keyword-research";
export const FINAL_PROJECT_REPORT_SOURCE_USP = "usp-headline-optimization";
export const FINAL_PROJECT_REPORT_SOURCE_TECH = "site-tech-re-audit-report";

export const FINAL_PROJECT_REPORT_FILENAME_SUFFIX = "Final SEO-GEO Project Report";

export interface FinalProjectReportWin {
  metric: string;
  before: string;
  after: string;
  sourceTag: string;
}

export interface FinalProjectReportFlag {
  flag: string;
  severity: string;
  source: string;
  recommendedNextStep?: string;
}

export interface FinalReportDocumentTable {
  headers: string[];
  rows: string[][];
}

export interface FinalReportDocumentSection {
  id: string;
  title: string;
  sourceTags: string[];
  paragraphs: string[];
  table?: FinalReportDocumentTable;
}

export interface FinalProjectReportDocument {
  propertyName: string;
  engagementPeriod: { start: string; end: string };
  preparedDate: string;
  sections: FinalReportDocumentSection[];
}

export function buildFinalProjectReportFilename(propertyName: string): string {
  const cleaned = propertyName
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || "Property";
  return `${base} - Final SEO-GEO Project Report.docx`;
}

function toText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value);
}

function makeSection(
  id: string,
  title: string,
  sourceTags: string[],
  paragraphs: string[],
  table?: FinalReportDocumentTable,
): FinalReportDocumentSection {
  return { id, title, sourceTags, paragraphs, table };
}

function taskIdForMilestone(taskName: string): string {
  const normalized = taskName.toLowerCase();
  if (normalized.includes("keyword")) return FINAL_PROJECT_REPORT_SOURCE_KEYWORD_RESEARCH;
  if (normalized.includes("headline") || normalized.includes("usp")) return FINAL_PROJECT_REPORT_SOURCE_USP;
  if (normalized.includes("technical") || normalized.includes("audit")) return FINAL_PROJECT_REPORT_SOURCE_TECH;
  return "";
}

export function buildFinalProjectReportDocument(opts: {
  input: FinalSeoGeoProjectReportInput;
  draft: FinalSeoGeoProjectReportDraft;
  dependencyOutputs?: Record<string, unknown>;
  preparedDate?: string;
}): FinalProjectReportDocument {
  const preparedDate = opts.preparedDate ?? new Date().toISOString().slice(0, 10);
  const sourceKeywordResearch = `[${FINAL_PROJECT_REPORT_SOURCE_KEYWORD_RESEARCH}]`;
  const sourceUsp = `[${FINAL_PROJECT_REPORT_SOURCE_USP}]`;
  const sourceTech = `[${FINAL_PROJECT_REPORT_SOURCE_TECH}]`;

  const dependencyOutputs = opts.dependencyOutputs ?? {};
  const keywordOutput = (dependencyOutputs[FINAL_PROJECT_REPORT_SOURCE_KEYWORD_RESEARCH] ??
    {}) as Record<string, unknown>;
  const uspOutput = (dependencyOutputs[FINAL_PROJECT_REPORT_SOURCE_USP] ?? {}) as Record<string, unknown>;
  const techOutput = (dependencyOutputs[FINAL_PROJECT_REPORT_SOURCE_TECH] ?? {}) as Record<string, unknown>;

  const wins = opts.draft.wins ?? [];
  const outstandingFlags = (opts.draft.outstandingFlags ?? []) as FinalProjectReportFlag[];
  const milestoneTaskIds = new Set(
    (opts.draft.deliverableMilestones ?? []).map((milestone) => taskIdForMilestone(milestone.taskName)),
  );
  const usedSources = Array.from(
    new Set(
      [
        ...(milestoneTaskIds.has(FINAL_PROJECT_REPORT_SOURCE_KEYWORD_RESEARCH) ? [sourceKeywordResearch] : []),
        ...(milestoneTaskIds.has(FINAL_PROJECT_REPORT_SOURCE_USP) ? [sourceUsp] : []),
        ...(milestoneTaskIds.has(FINAL_PROJECT_REPORT_SOURCE_TECH) ? [sourceTech] : []),
      ].filter((tag, index, all) => all.indexOf(tag) === index),
    ),
  );

  const sections: FinalReportDocumentSection[] = [];

  // 1. Cover
  sections.push(
    makeSection(
      "cover",
      "Final SEO/GEO Project Report",
      [],
      [
        opts.input.property.name,
        "Final SEO/GEO Project Report",
        `Engagement period: ${opts.input.engagementStartDate} to ${opts.input.engagementEndDate}`,
        `Prepared: ${preparedDate}`,
      ],
    ),
  );

  // 2. Executive summary
  const executiveParagraphs = [toText(opts.draft.executiveSummary) || "Data not provided"];
  if (wins.length > 0) {
    executiveParagraphs.push(
      `Key measured wins: ${wins.map((win) => `${win.metric} (${win.sourceTag})`).join("; ")}.`,
    );
  } else {
    executiveParagraphs.push("No measured comparison available.");
  }
  executiveParagraphs.push(`Outstanding flags: ${outstandingFlags.length}.`);
  sections.push(
    makeSection(
      "executive-summary",
      "Executive Summary",
      usedSources,
      executiveParagraphs,
    ),
  );

  // 3. Deliverables completed
  sections.push(
    makeSection(
      "deliverables-completed",
      "Deliverables Completed",
      usedSources,
      ["End-of-engagement deliverable status from the dependency task outputs."],
      {
        headers: ["Deliverable", "Task ID", "Status", "Completed date", "Output file"],
        rows: (opts.draft.deliverableMilestones ?? []).map((milestone) => [
          `${toText(milestone.taskName)} (${toText(milestone.taskCategory)})`,
          taskIdForMilestone(milestone.taskName),
          toText(milestone.status),
          "",
          "",
        ]),
      },
    ),
  );

  // 4. Keyword research results
  sections.push(
    makeSection(
      "keyword-research",
      "Keyword Research Results",
      [sourceKeywordResearch],
      [
        `Keywords analysed: ${toText(keywordOutput.totalKeywords) || "Data not provided"}.`,
        `Primary and secondary targets: ${toText(keywordOutput.primaryTargets) || "Data not provided"}.`,
        ...(Array.isArray(keywordOutput.topOpportunities)
          ? keywordOutput.topOpportunities.slice(0, 15).map((opportunity) => {
              const row = opportunity as Record<string, unknown>;
              return `Keyword: ${toText(row.keyword)}; Volume: ${toText(row.volume)}; Difficulty: ${toText(row.kd)}; Target page: ${toText(row.page)}.`;
            })
          : ["Top opportunities: Data not provided."]),
      ],
    ),
  );

  // 5. USP and headline optimization
  sections.push(
    makeSection(
      "usp-headline-optimization",
      "USP and Headline Optimization",
      [sourceUsp],
      [toText(uspOutput.headlineRationale) || "Data not provided"],
    ),
  );

  // 6. Technical re-audit
  sections.push(
    makeSection(
      "technical-re-audit",
      "Technical Re-Audit",
      [sourceTech],
      [
        `Issues fixed: ${toText(techOutput.issuesFixed) || "Data not provided"}.`,
        `Issues still open: ${toText(techOutput.issuesOpen) || "Data not provided"}.`,
      ],
      {
        headers: ["Severity", "Issues fixed", "Issues still open"],
        rows: [
          [
            "Critical",
            toText(techOutput.criticalFixed) || "Data not provided",
            toText(techOutput.criticalOpen) || "Data not provided",
          ],
          [
            "High",
            toText(techOutput.highFixed) || "Data not provided",
            toText(techOutput.highOpen) || "Data not provided",
          ],
          [
            "Medium",
            toText(techOutput.mediumFixed) || "Data not provided",
            toText(techOutput.mediumOpen) || "Data not provided",
          ],
          [
            "Low",
            toText(techOutput.lowFixed) || "Data not provided",
            toText(techOutput.lowOpen) || "Data not provided",
          ],
        ],
      },
    ),
  );

  // 7. Wins
  sections.push(
    makeSection(
      "wins",
      "Wins",
      wins.map((win) => win.sourceTag).filter((tag, index, all) => all.indexOf(tag) === index),
      wins.length > 0
        ? wins.map((win) => `${win.metric}: before ${win.before}, after ${win.after} (${win.sourceTag}).`)
        : ["No measured comparison available."],
    ),
  );

  // 8. Outstanding flags
  sections.push(
    makeSection(
      "outstanding-flags",
      "Outstanding Flags",
      [sourceKeywordResearch, sourceUsp, sourceTech],
      outstandingFlags.map(
        (flag) =>
          `${flag.flag} — Severity: ${flag.severity}; Source: ${flag.source}; Next step: ${flag.recommendedNextStep ?? "TBD"}.`,
      ),
      {
        headers: ["Flag", "Severity", "Source", "Recommended next step", "Owner"],
        rows: outstandingFlags.map((flag) => [
          flag.flag,
          flag.severity,
          flag.source,
          flag.recommendedNextStep ?? "",
          "",
        ]),
      },
    ),
  );

  // 9. Appendix
  sections.push(
    makeSection(
      "appendix",
      "Appendix",
      [sourceKeywordResearch, sourceUsp, sourceTech],
      [
        `Data sources: ${sourceKeywordResearch}, ${sourceUsp}, ${sourceTech}.`,
        "Methodology: measurements are labeled measured, estimated, or unavailable as reported by the dependency tasks.",
      ],
    ),
  );

  return {
    propertyName: opts.input.property.name,
    engagementPeriod: { start: opts.input.engagementStartDate, end: opts.input.engagementEndDate },
    preparedDate,
    sections,
  };
}
