export type FinalReportStepStatus = "ready" | "coming_soon" | "blocked";

export interface FinalReportStepConfig {
  id: string;
  number: number;
  label: string;
  status: FinalReportStepStatus;
  description: string;
}

export const FINAL_REPORT_STEPS: FinalReportStepConfig[] = [
  {
    id: "compile-deliverables",
    number: 1,
    label: "Compile deliverables",
    status: "ready",
    description: "Compile the executive engagement report from completed deliverables.",
  },
  {
    id: "referring-domains-backlink-summary",
    number: 2,
    label: "Referring domains & backlink summary",
    status: "ready",
    description: "Summarize validated referring domains from the Referring Domains converter.",
  },
  {
    id: "wins-results-summary",
    number: 3,
    label: "Wins and results summary",
    status: "coming_soon",
    description: "Highlight wins and measurable outcomes.",
  },
  {
    id: "visual-deck-pdf",
    number: 4,
    label: "Visual deck / PDF",
    status: "coming_soon",
    description: "Generate a visual deck and PDF handoff.",
  },
  {
    id: "client-handoff",
    number: 5,
    label: "Client handoff",
    status: "coming_soon",
    description: "Package the final client handoff.",
  },
];
