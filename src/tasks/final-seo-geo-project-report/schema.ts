import { z } from "zod";

export const deliverableMilestoneItemSchema = z.object({
  taskCategory: z.enum(["On Page", "Technical", "Off Page", "Local", "Reporting"]),
  taskName: z.string().min(1),
  status: z.enum(["completed", "verified_live", "pending_client_action"]),
  primaryImpact: z.string().min(5),
  evidenceOrOutputUrl: z.string().optional(),
});

export const referringDomainsRunSummarySchema = z.object({
  propertyName: z.string(),
  filename: z.string(),
  generatedAt: z.string(),
  summary: z.object({
    inputRows: z.number(),
    mergedRows: z.number(),
    keptRows: z.number(),
    removedByAscore: z.number(),
    removedInvalid: z.number(),
    unverified: z.number(),
    validityChecked: z.boolean(),
    ascoreThreshold: z.number(),
    minAscoreKept: z.number().nullable(),
    maxAscoreKept: z.number().nullable(),
    bands: z.object({ "6-9": z.number(), "10-29": z.number(), "30-49": z.number(), "50+": z.number() }),
  }),
  rows: z.array(z.object({
    "Domain ascore": z.number(),
    Domain: z.string(),
    Backlinks: z.number(),
    "IP Address": z.string(),
    Country: z.string(),
    "First seen": z.string(),
    "Last seen": z.string(),
  })),
}).optional();

export const finalSeoGeoProjectReportInputSchema = z.object({
  propertyId: z.string().uuid().optional(),
  property: z.object({
    name: z.string().min(1),
    brand: z.string().default("Independent"),
    city: z.string().min(1),
    state: z.string().length(2),
    url: z.string().url(),
    brandGuidelines: z.string().optional(),
  }),
  engagementStartDate: z.string().default("2026-01-01"),
  engagementEndDate: z.string().default("2026-12-31"),
  completedTasksCount: z.number().int().nonnegative().default(22),
  referringDomainsRun: referringDomainsRunSummarySchema,
});

export type FinalSeoGeoProjectReportInput = z.infer<
  typeof finalSeoGeoProjectReportInputSchema
>;

export const finalSeoGeoProjectReportDraftSchema = z.object({
  executiveSummary: z.string().min(30),
  overallProjectScore: z.number().min(0).max(100),
  deliverableMilestones: z.array(deliverableMilestoneItemSchema),
  quantifiableResults: z.object({
    keywordsInTop10: z.number().int().nonnegative(),
    technicalIssuesResolvedPercent: z.number().min(0).max(100),
    organicTrafficGrowthPercent: z.number(),
    aiEngineMentionRatePercent: z.number().min(0).max(100),
  }),
  ongoingMaintenanceChecklist: z.array(z.string()).min(3),
  strategicRoadmapNext12Months: z.array(z.string()).min(2),
});

export type FinalSeoGeoProjectReportDraft = z.infer<
  typeof finalSeoGeoProjectReportDraftSchema
>;
