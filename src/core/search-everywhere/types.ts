import type { FullWebsiteAuditReport } from "@/core/full-audit/types";
import type { WebsiteVertical } from "@/tasks/_shared/website-vertical";

export type SearchEverywherePillarId = "seo" | "aeo" | "geo" | "aio" | "sxo";

export type SignalStatus = "pass" | "warning" | "fail" | "unavailable";

export type SignalProvenance = "measured" | "estimated" | "unavailable";

export interface SearchEverywhereSignal {
  id: string;
  label: string;
  score: number | null;
  status: SignalStatus;
  provenance: SignalProvenance;
  evidence: string;
  remediation: string;
}

export interface SearchEverywherePillar {
  id: SearchEverywherePillarId;
  code: "SEO" | "AEO" | "GEO" | "AIO" | "SXO";
  title: string;
  question: string;
  score: number;
  status: SignalStatus;
  provenance: SignalProvenance;
  signals: SearchEverywhereSignal[];
}

export interface SearchEverywhereDomTelemetry {
  questionHeadingCount: number;
  directAnswerBlockCount: number;
  listCount: number;
  tableCount: number;
  faqAccordionCount: number;
  semanticLandmarkCount: number;
  interactiveActionCount: number;
  reviewSignalsDetected: boolean;
  sameAsSocialCount: number;
  researchCitationSignals: number;
}

export interface SearchEverywhereReport {
  targetUrl: string;
  domain: string;
  vertical: WebsiteVertical;
  verticalLabel: string;
  overallScore: number;
  createdAt: string;
  durationMs: number;
  pillars: SearchEverywherePillar[];
  domTelemetry: SearchEverywhereDomTelemetry;
  auditReport: FullWebsiteAuditReport;
  topActions: Array<{
    pillar: SearchEverywherePillar["code"];
    signalLabel: string;
    severity: "high" | "medium";
    remediation: string;
  }>;
}
