import type { TaskRunFlag } from "@/core/runs";
import type {
  FinalSeoGeoProjectReportDraft,
  FinalSeoGeoProjectReportInput,
} from "./schema";
import { buildFinalProjectReportDocument, buildFinalProjectReportFilename } from "./document";
import { buildFinalProjectReportDocx } from "./docx";

export interface FinalSeoGeoProjectReportOutput {
  property: FinalSeoGeoProjectReportInput["property"];
  engagementPeriod: {
    start: string;
    end: string;
  };
  overallProjectScore: number;
  executiveSummary: string;
  deliverableMilestones: FinalSeoGeoProjectReportDraft["deliverableMilestones"];
  quantifiableResults: FinalSeoGeoProjectReportDraft["quantifiableResults"];
  ongoingMaintenanceChecklist: string[];
  strategicRoadmapNext12Months: string[];
  completedDeliverablesCount: number;
  reportCompletedAt: string;
  filename: string;
  document: ReturnType<typeof buildFinalProjectReportDocument>;
  docxBase64: string;
}

export async function renderFinalProjectReportOutput(opts: {
  input: FinalSeoGeoProjectReportInput;
  draft: FinalSeoGeoProjectReportDraft;
  flags: TaskRunFlag[];
}): Promise<{ outputUrl: string | null; output: FinalSeoGeoProjectReportOutput }> {
  const document = buildFinalProjectReportDocument({
    input: opts.input,
    draft: opts.draft,
    dependencyOutputs: opts.input.dependencyOutputs ?? {},
  });

  const docx = await buildFinalProjectReportDocx(document);

  const output: FinalSeoGeoProjectReportOutput = {
    property: opts.input.property,
    engagementPeriod: {
      start: opts.input.engagementStartDate,
      end: opts.input.engagementEndDate,
    },
    overallProjectScore: opts.draft.overallProjectScore,
    executiveSummary: opts.draft.executiveSummary,
    deliverableMilestones: opts.draft.deliverableMilestones,
    quantifiableResults: opts.draft.quantifiableResults,
    ongoingMaintenanceChecklist: opts.draft.ongoingMaintenanceChecklist ?? [],
    strategicRoadmapNext12Months: opts.draft.strategicRoadmapNext12Months ?? [],
    completedDeliverablesCount: opts.draft.deliverableMilestones?.length ?? 0,
    reportCompletedAt: new Date().toISOString(),
    filename: buildFinalProjectReportFilename(opts.input.property.name),
    document,
    docxBase64: docx.base64,
  };

  return { outputUrl: null, output };
}
