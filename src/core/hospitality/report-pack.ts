import { buildZipArchive, type ZipFileEntry } from "./exporters";
import { COGWHEEL_TEMPLATE_REFS } from "./template-links";
import {
  prepareCitationNapDeliverable,
  prepareCompsetsGapDeliverable,
  prepareDiscoverySessionDeliverable,
  prepareHeadingStructureDeliverable,
  prepareImageOptimizationDeliverable,
  prepareInterpageLinkingDeliverable,
  prepareKeywordResearchDeliverable,
  prepareMenuAuditDeliverable,
  prepareTitleMetaDeliverable,
  prepareUspHeadlineDeliverable,
} from "./onpage-local-engine";
import { runPreExportQA, type PreExportQaResult } from "./qa-gate";
import {
  prepareBaselineSeoAiReport,
  prepareCompSetRankingXlsx,
  prepareFinal18SlideReport,
  prepareMonthlySeoVisibilityReport,
  prepareQuarterlySeoAiReport,
  prepareTechnicalDeckReport,
} from "./reports-engine";
import {
  prepareBacklinkExecutionDeliverable,
  prepareCompetitorsBacklinkDeliverable,
  prepareDuplicateContentDeliverable,
  prepareEmailOutreachDeliverable,
  prepareGbpPostingsDeliverable,
  preparePrDistro2027Deliverable,
  prepareSitemapNavigationDeliverable,
  prepareStrategyListDeliverable,
} from "./technical-offpage-engine";
import type {
  HospitalityDatasetBundle,
  HospitalityPropertyProfile,
} from "./types";

export interface PreparedAnyDeliverable {
  deliverableNumber: number;
  deliverableId: string;
  filename: string;
  qa: PreExportQaResult;
  buildBinary: () => Promise<Uint8Array>;
}

export function prepareAllActive26Deliverables(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedAnyDeliverable[] {
  const items: PreparedAnyDeliverable[] = [
    prepareDiscoverySessionDeliverable(profile, datasets), // #1
    prepareBaselineSeoAiReport(profile, datasets), // #2
    prepareKeywordResearchDeliverable(profile, datasets), // #3
    prepareCompsetsGapDeliverable(profile, datasets), // #4
    prepareCompSetRankingXlsx(profile, datasets), // #5
    prepareTitleMetaDeliverable(profile, datasets), // #6
    prepareUspHeadlineDeliverable(profile, datasets), // #7
    prepareHeadingStructureDeliverable(profile, datasets), // #8
  ];

  if (profile.optionalMenuAuditEnabled) {
    items.push(prepareMenuAuditDeliverable(profile, datasets)); // #9
  }

  items.push(
    prepareInterpageLinkingDeliverable(profile, datasets), // #10
    prepareImageOptimizationDeliverable(profile, datasets), // #11
    prepareTechnicalDeckReport("technical-audit", profile, datasets), // #12
    prepareSitemapNavigationDeliverable(profile, datasets), // #13
    prepareDuplicateContentDeliverable(profile, datasets), // #14
    prepareTechnicalDeckReport("schema-markup", profile, datasets), // #15
    prepareTechnicalDeckReport("site-tech-reaudit", profile, datasets), // #16
    prepareStrategyListDeliverable(profile, datasets), // #17
    prepareEmailOutreachDeliverable(profile) // #18
  );

  if (profile.optionalGbpEnabled) {
    items.push(prepareGbpPostingsDeliverable(profile)); // #19
  }

  items.push(
    preparePrDistro2027Deliverable(profile), // #20
    prepareCompetitorsBacklinkDeliverable(profile, datasets), // #21
    prepareBacklinkExecutionDeliverable(profile, datasets), // #22
    prepareCitationNapDeliverable(profile, datasets), // #23
    prepareMonthlySeoVisibilityReport(profile, datasets), // #24
    prepareQuarterlySeoAiReport(profile, datasets), // #25
    prepareFinal18SlideReport(profile, datasets) // #26
  );

  return items.sort((a, b) => a.deliverableNumber - b.deliverableNumber);
}

export function resolveDeliverablePackZipFilename(
  profile: HospitalityPropertyProfile,
  date = new Date()
): string {
  const slug =
    (profile.slug || profile.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "property";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  return `${slug}-SEO-GEO-Deliverables-${yyyy}-${mm}.zip`;
}

export async function buildClientDeliverablePackZip(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): Promise<{
  zipFilename: string;
  zipBytes: Uint8Array;
  qa: PreExportQaResult;
  manifestJson: string;
  fileCount: number;
  includedNumbers: number[];
}> {
  const allItems = prepareAllActive26Deliverables(profile, datasets);
  const zipFilename = resolveDeliverablePackZipFilename(profile);
  const blockedItems = allItems.filter((item) => item.qa.blocked);
  const anyAwaiting = allItems.some((item) => item.qa.status === "amber");

  const packQa = runPreExportQA("full-deliverable-pack-zip", {
    filename: zipFilename,
    property: profile,
    hasAwaitingDataPlaceholders: anyAwaiting,
    docTextBlocks: blockedItems.map((b) => `#VALUE! Blocked child deliverable: ${b.filename}`),
  });

  const zipEntries: ZipFileEntry[] = [];
  const manifestEntries: Array<{
    deliverableNumber: number;
    deliverableId: string;
    filename: string;
    templateUrl: string | null;
    qaStatus: string;
    byteSize: number;
  }> = [];
  const skippedOutputs: Array<{
    deliverableNumber: number;
    deliverableId: string;
    filename: string;
    reason: string;
  }> = [];

  for (const item of allItems) {
    const tpl = COGWHEEL_TEMPLATE_REFS.find((r) => r.number === item.deliverableNumber);
    if (item.qa.blocked) {
      skippedOutputs.push({
        deliverableNumber: item.deliverableNumber,
        deliverableId: item.deliverableId,
        filename: item.filename,
        reason: "Blocked by Pre-Export QA Gate",
      });
      continue;
    }
    const bytes = await item.buildBinary();
    zipEntries.push({ filename: item.filename, data: bytes });
    manifestEntries.push({
      deliverableNumber: item.deliverableNumber,
      deliverableId: item.deliverableId,
      filename: item.filename,
      templateUrl: tpl?.templateUrl ?? null,
      qaStatus: item.qa.status,
      byteSize: bytes.byteLength,
    });
  }

  const manifestObj = {
    platform: "SEO & GEO Studio — Hospitality Automation Platform",
    generatedAt: new Date().toISOString(),
    property: {
      name: profile.name,
      nameCode: profile.nameCode,
      domain: profile.domain,
      propertyType: profile.propertyType,
      baselineCohort:
        profile.baselineCohort === "current"
          ? "Current Cohort (Post-Oct 1, 2026)"
          : "Pre-Oct 1, 2026 Cohort",
    },
    contractGuardrails: {
      additionalApiCost: "$0 additional API cost (existing SEMrush / Visibility Suite subscriptions assumed; hosting plan must be confirmed for commercial agency use)",
      nonBrandedVolumeFloor: 40,
      competitorBacklinkAsFloor: 6,
      silentFabricationCount: 0,
    },
    sourceFiles: datasets.ingestLogs.map((l) => ({
      filename: l.filename,
      detectedType: l.detectedType,
      rowsAccepted: l.rowsAccepted,
      isSampleFixture: Boolean(l.isSampleFixture),
    })),
    packQaStatus: packQa.status,
    deliverablesIncluded: manifestEntries.length,
    skippedOutputs,
    deliverables: manifestEntries,
  };

  const manifestJson = JSON.stringify(manifestObj, null, 2);
  zipEntries.push({
    filename: "QA-Verification-Manifest.json",
    data: manifestJson,
  });

  const zipBytes = buildZipArchive(zipEntries);

  return {
    zipFilename,
    zipBytes,
    qa: packQa,
    manifestJson,
    fileCount: manifestEntries.length,
    includedNumbers: manifestEntries.map((m) => m.deliverableNumber),
  };
}
