import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ingestUniversalFile } from "../src/core/hospitality/ingest-parser";
import {
  measureMetaPixelWidth,
  measureTitlePixelWidth,
  prepareCitationNapDeliverable,
  prepareInterpageLinkingDeliverable,
  prepareMenuAuditDeliverable,
  prepareTitleMetaDeliverable,
} from "../src/core/hospitality/onpage-local-engine";
import { runPreExportQA } from "../src/core/hospitality/qa-gate";
import {
  buildClientDeliverablePackZip,
  prepareAllActive26Deliverables,
} from "../src/core/hospitality/report-pack";
import {
  filterNonBrandedKeywordsVol40,
  prepareFinal18SlideReport,
  prepareMonthlySeoVisibilityReport,
} from "../src/core/hospitality/reports-engine";
import {
  buildLabeledQaSampleFixture,
  createDefaultPropertyProfile,
  createEmptyDatasetBundle,
} from "../src/core/hospitality/store";
import {
  computeJaccardSimilarityPct,
  filterCompetitorBacklinksAs6,
  prepareCompetitorsBacklinkDeliverable,
  prepareDuplicateContentDeliverable,
} from "../src/core/hospitality/technical-offpage-engine";
import { AWAITING_EXPORT_LABEL, DELIVERABLE_CATALOG } from "../src/core/hospitality/types";

describe("Hospitality 26-Deliverable Automation Platform & Flagship /reports Suite", () => {
  it("catalogs all 26 numbered agency deliverables with exact template filenames", () => {
    expect(DELIVERABLE_CATALOG).toHaveLength(26);
    const numbers = DELIVERABLE_CATALOG.map((d) => d.number);
    expect(numbers).toEqual(Array.from({ length: 26 }, (_, i) => i + 1));
  });

  it("enforces Zero Silent Fabrication (N/A — Awaiting Export) when datasets are empty", () => {
    const profile = createDefaultPropertyProfile({ name: "Milan Harbor Hotel", nameCode: "MILHH" });
    const empty = createEmptyDatasetBundle();
    const monthly = prepareMonthlySeoVisibilityReport(profile, empty);

    expect(monthly.filename).toBe("Monthly SEO Visibility Analysis - Milan Harbor Hotel.pptx");
    expect(monthly.qa.blocked).toBe(false);
    expect(monthly.qa.status).toBe("amber");
    expect(monthly.deckSpec?.slides[0]?.kpis?.[0]?.value).toBe(AWAITING_EXPORT_LABEL);
  });

  it("auto-detects and deduplicates SEMrush CSVs, Backlink CSVs, and Site Audit PDFs", () => {
    let bundle = createEmptyDatasetBundle();
    const enc = new TextEncoder();

    const kwCsv = [
      "Keyword,Search Volume,Position,Previous Position,Traffic,URL",
      "luxury hotel boston,1900,4,9,310,https://hotel.com/",
      "Luxury Hotel Boston,1900,4,9,310,https://hotel.com/",
      "low vol query,25,6,8,3,https://hotel.com/faq",
    ].join("\n");

    const resKw = ingestUniversalFile(bundle, "semrush-positions.csv", enc.encode(kwCsv));
    bundle = resKw.next;
    expect(resKw.log.detectedType).toBe("semrush_positions");
    expect(bundle.keywords).toHaveLength(2);
    expect(resKw.log.duplicatesRemoved).toBe(1);

    const pdfMock = "%PDF-1.4 (Site Health 88%) (Errors 4) (Warnings 17) (Crawled Pages 62)";
    const resPdf = ingestUniversalFile(bundle, "semrush-site-audit.pdf", enc.encode(pdfMock));
    bundle = resPdf.next;
    expect(resPdf.log.detectedType).toBe("site_audit_pdf");
    expect(bundle.siteAudit?.healthScore).toBe(88);
    expect(bundle.siteAudit?.errors).toBe(4);
    expect(bundle.siteAudit?.warnings).toBe(17);
  });

  it("strictly filters Non-Branded Visibility keywords to Search Volume >= 40 across Branded/Vanity/Indy routing", () => {
    const brandedProp = createDefaultPropertyProfile({
      name: "The Grand Harbor Hotel",
      propertyType: "Branded",
      brandChain: "Marriott",
      brandRegexPattern: "marriott|grand\\s*harbor",
    });
    const fixture = buildLabeledQaSampleFixture(brandedProp);
    const filtered = filterNonBrandedKeywordsVol40(fixture.keywords, brandedProp);

    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((k) => (k.volume ?? 0) >= 40)).toBe(true);
    expect(filtered.some((k) => k.keyword.includes("grand harbor"))).toBe(false);
    expect(filtered.some((k) => k.keyword.includes("micro niche low vol"))).toBe(false);

    // Independent property treats generic brandChain tokens as non-branded if not matching property name
    const indyProp = createDefaultPropertyProfile({
      name: "Beacon Cove Boutique",
      propertyType: "Independent",
      brandChain: "",
      brandRegexPattern: "",
    });
    const indyFiltered = filterNonBrandedKeywordsVol40(fixture.keywords, indyProp);
    expect(indyFiltered.every((k) => (k.volume ?? 0) >= 40)).toBe(true);
  });

  it("generates an exact 18-slide Final SEO/GEO Master Deck (#26) and routes Current vs. Pre-Oct 1, 2026 cohorts", () => {
    const currentProfile = createDefaultPropertyProfile({
      name: "Harbor Grand",
      baselineCohort: "current",
    });
    const legacyProfile = createDefaultPropertyProfile({
      name: "Harbor Grand",
      baselineCohort: "pre_oct_2026",
    });
    const fixture = buildLabeledQaSampleFixture(currentProfile);

    const currentDeck = prepareFinal18SlideReport(currentProfile, fixture);
    const legacyDeck = prepareFinal18SlideReport(legacyProfile, fixture);

    expect(currentDeck.deckSpec?.slides).toHaveLength(18);
    expect(legacyDeck.deckSpec?.slides).toHaveLength(18);
    expect(currentDeck.qa.status).toBe("green");
    expect(legacyDeck.qa.status).toBe("green");

    expect(currentDeck.deckSpec?.slides[3]?.title).toContain("Post-Oct 1, 2026");
    expect(legacyDeck.deckSpec?.slides[3]?.title).toContain("Pre-Oct 1, 2026");
  });

  it("strictly filters Competitors Backlink Analysis (#21) to Authority Score (AS) >= 6", () => {
    const profile = createDefaultPropertyProfile();
    const fixture = buildLabeledQaSampleFixture(profile);

    // Fixture includes an AS 3 scraper domain
    expect(fixture.backlinks.some((b) => b.authorityScore < 6)).toBe(true);

    const { qualified, strippedCount } = filterCompetitorBacklinksAs6(fixture.backlinks);
    expect(strippedCount).toBeGreaterThanOrEqual(1);
    expect(qualified.every((b) => b.authorityScore >= 6)).toBe(true);

    const deliverable = prepareCompetitorsBacklinkDeliverable(profile, fixture);
    expect(deliverable.qa.status).toBe("green");
    expect(deliverable.qa.blocked).toBe(false);
  });

  it("blocks broken exports in runPreExportQA on formula errors, <40 Vol leaks, <6 AS leaks, slide overflow, or wrong filenames", () => {
    const profile = createDefaultPropertyProfile({ name: "Test Hotel", nameCode: "TSTHT" });

    // Formula error (#DIV/0!) + <40 volume leak + slide overflow + wrong filename
    const badQa = runPreExportQA("monthly-seo-visibility", {
      filename: "Wrong Filename.pptx",
      property: profile,
      nonBrandedKeywordVolumes: [120, 25],
      slides: [
        {
          slideNumber: 1,
          title: "Overflow Slide",
          bullets: ["Growth delta: #DIV/0!"],
          tableRows: Array.from({ length: 14 }, (_, i) => [`kw-${i}`, 100]),
          maxSafeRows: 10,
        },
      ],
    });

    expect(badQa.status).toBe("red");
    expect(badQa.blocked).toBe(true);
    expect(badQa.checks.find((c) => c.id === "zero_formula_errors")?.status).toBe("red");
    expect(badQa.checks.find((c) => c.id === "strict_filter_enforcement")?.status).toBe("red");
    expect(badQa.checks.find((c) => c.id === "slide_overflow_protection")?.status).toBe("red");
    expect(badQa.checks.find((c) => c.id === "template_parity")?.status).toBe("red");

    // AS < 6 leak
    const badAsQa = runPreExportQA("competitors-backlink-analysis", {
      filename: "Competitors Backlink Analysis - Test Hotel.xlsx",
      property: profile,
      backlinkAuthorityScores: [45, 4],
    });
    expect(badAsQa.blocked).toBe(true);
    expect(badAsQa.checks.find((c) => c.id === "strict_filter_enforcement")?.status).toBe("red");
  });

  it("validates Title/Meta pixel widths (#6), Menu Audit namecode (#9), Marriott vs Soft/Vanity Interpage Linking (#10), Jaccard >=80% Duplicate Content (#14), and NAP Citations (#23)", async () => {
    const marriottProp = createDefaultPropertyProfile({
      name: "Seaport Hotel",
      nameCode: "BOSSEA",
      interpageTemplateFormat: "marriott",
    });
    const vanityProp = createDefaultPropertyProfile({
      name: "Seaport Hotel",
      nameCode: "BOSSEA",
      interpageTemplateFormat: "soft_vanity",
    });
    const fixture = buildLabeledQaSampleFixture(marriottProp);

    // #6 Title & Meta pixel compliance on generated drafts
    const titleMeta = prepareTitleMetaDeliverable(marriottProp, fixture);
    const tmRow = titleMeta.sheets?.[0]?.rows[0] ?? [];
    expect(Number(tmRow[6])).toBeLessThanOrEqual(580);
    expect(Number(tmRow[11])).toBeLessThanOrEqual(920);
    expect(measureTitlePixelWidth("Short Hotel Title")).toBeLessThanOrEqual(580);
    expect(measureMetaPixelWidth("Concise direct booking description for Boston guests.")).toBeLessThanOrEqual(920);

    // #9 Menu Audit uses HOTEL NAMECODE
    const menu = prepareMenuAuditDeliverable(marriottProp, fixture);
    expect(menu.filename).toBe("Menu Audit - BOSSEA.xlsx");

    // #10 Interpage Linking toggles Marriott vs Soft/Vanity headers
    const marriottLinks = prepareInterpageLinkingDeliverable(marriottProp, fixture);
    const vanityLinks = prepareInterpageLinkingDeliverable(vanityProp, fixture);
    expect(marriottLinks.sheets?.[0]?.headers[0]).toBe("Marriott Brand Hub");
    expect(vanityLinks.sheets?.[0]?.headers[0]).toBe("Soft / Vanity Experiential Pillar");

    // #14 Duplicate Content Jaccard >= 80%
    const sim = computeJaccardSimilarityPct(
      "Explore spacious Boston Harbor suites with floor to ceiling windows and balconies.",
      "Explore spacious Boston Harbor suites with floor to ceiling windows and balconies."
    );
    expect(sim).toBe(100);
    const dupes = prepareDuplicateContentDeliverable(marriottProp, fixture);
    expect(dupes.sheets?.[0]?.rows.length).toBeGreaterThanOrEqual(1);

    // #23 Citation NAP mismatch detection
    const citations = prepareCitationNapDeliverable(marriottProp, fixture);
    const verdicts = citations.sheets?.[0]?.rows.map((r) => String(r[5])) ?? [];
    expect(verdicts.some((v) => v === "EXACT NAP MATCH")).toBe(true);
    expect(verdicts.some((v) => v.includes("FLAGGED:"))).toBe(true);

    // Verify real parseable XLSX binary output
    const xlsxBytes = await citations.buildBinary();
    const parsedWb = XLSX.read(xlsxBytes, { type: "array" });
    expect(parsedWb.SheetNames).toContain("NAP Citation Consistency");
  });

  it("prepares all 26 active deliverables and builds a valid full-property ZIP pack with QA-Verification-Manifest.json", async () => {
    const profile = createDefaultPropertyProfile({
      name: "Grand Harbor",
      slug: "grand-harbor",
      optionalMenuAuditEnabled: true,
      optionalGbpEnabled: true,
    });
    const fixture = buildLabeledQaSampleFixture(profile);

    const all26 = prepareAllActive26Deliverables(profile, fixture);
    expect(all26).toHaveLength(26);
    expect(all26.every((d) => !d.qa.blocked)).toBe(true);

    const pack = await buildClientDeliverablePackZip(profile, fixture);
    expect(pack.fileCount).toBe(26);
    expect(pack.zipFilename).toMatch(/^grand-harbor-SEO-GEO-Deliverables-\d{4}-\d{2}\.zip$/);
    // PK\x03\x04 ZIP magic header
    expect(pack.zipBytes[0]).toBe(0x50);
    expect(pack.zipBytes[1]).toBe(0x4b);
    expect(pack.manifestJson).toContain('"deliverablesIncluded": 26');
    expect(pack.manifestJson).toContain('"paidApiEgress": "$0 (Zero Paid External LLM APIs)"');
  });
});
