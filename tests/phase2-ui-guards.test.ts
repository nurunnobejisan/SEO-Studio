/** Phase 1/2 design + honesty source guards and shared-pattern render tests. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  InlineAlert,
  LoadingState,
  ProvenanceBadge,
} from "../src/components/data/index";
import {
  SignInRequired,
  isOperatorAuthFailure,
  signInHref,
} from "../src/components/shell/SignInRequired";

const root = process.cwd();
const src = (relativePath: string) => readFileSync(path.join(root, relativePath), "utf8");

describe("Phase 1/2 — shared shells, patterns, and provenance", () => {
  it("builds a same-origin sign-in link that returns to the current path", () => {
    expect(signInHref("/tasks?status=queued")).toBe("/sign-in?next=%2Ftasks%3Fstatus%3Dqueued");
    expect(signInHref("https://evil.example")).toBe("/sign-in?next=%2F");
    expect(signInHref("//evil.example")).toBe("/sign-in?next=%2F");
  });

  it("renders the shared operator sign-in CTA with the requested return path", () => {
    const html = renderToStaticMarkup(createElement(SignInRequired, { nextPath: "/tasks" }));
    expect(html).toContain("Operator sign-in required");
    expect(html).toContain("Sign in as operator to run this");
    expect(html).toContain("/sign-in?next=%2Ftasks");
    expect(html).toContain('role="alert"');
  });

  it("treats 401/403 as auth-required but excludes rate-limit responses", () => {
    expect(isOperatorAuthFailure({ status: 401 })).toBe(true);
    expect(isOperatorAuthFailure({ status: 403, code: "forbidden" })).toBe(true);
    expect(isOperatorAuthFailure({ status: 429, code: "rate_limited" })).toBe(false);
    expect(isOperatorAuthFailure({ status: 403, code: "rate_limit_exceeded" })).toBe(false);
  });

  it("renders shared loading/error patterns with live regions", () => {
    const loading = renderToStaticMarkup(createElement(LoadingState, { label: "Loading audit" }));
    const error = renderToStaticMarkup(
      createElement(InlineAlert, { variant: "error", title: "Audit failed" })
    );
    expect(loading).toContain('role="status"');
    expect(loading).toContain('aria-live="polite"');
    expect(loading).toContain("Loading audit");
    expect(error).toContain('role="alert"');
    expect(error).toContain('aria-live="assertive"');
  });

  it("labels every provenance state with one of the four allowed values", () => {
    const statuses = ["measured", "estimated", "imported", "unavailable"] as const;
    for (const status of statuses) {
      const html = renderToStaticMarkup(createElement(ProvenanceBadge, { status }));
      expect(html).toMatch(/Measured|Estimated|Imported|Unavailable/);
    }
    expect(
      renderToStaticMarkup(createElement(ProvenanceBadge, { status: "estimated" }))
    ).toContain("Estimated");
  });
});

describe("Phase 1/2 — source guards", () => {
  it("keeps breadcrumb ownership in AppShell and one version source", () => {
    const pageHeader = src("src/components/data/PageHeader.tsx");
    const pageHeaderImports = pageHeader.split("export interface")[0];
    expect(pageHeaderImports).not.toContain("Breadcrumb");
    expect(pageHeader).not.toContain("<Breadcrumb");
    expect(pageHeader).not.toContain("breadcrumbs=");

    const appShell = src("src/components/shell/AppShell.tsx");
    expect(appShell).toContain("<Breadcrumb>");
    expect(appShell).toContain("resolveBreadcrumbs(pathname)");

    const sidebarFooter = src("src/components/shell/SidebarStatusFooter.tsx");
    expect(sidebarFooter).toContain('from "@/lib/app-version"');
    expect(sidebarFooter).toContain("APP_VERSION_LABEL");
    expect(sidebarFooter).not.toContain("3.2.0");

    const platformPanels = src("src/components/PlatformPanels.tsx");
    expect(platformPanels).toContain("Gateway version");
  });

  it("has no duplicate global/page CTAs or manually added sheet close controls", () => {
    expect(src("src/components/shell/AppShell.tsx")).not.toContain("Run full audit");
    expect(src("src/components/shell/PublicHeader.tsx")).not.toContain("Open Studio");
    expect(src("src/components/pages/KeywordsDiscoveryDialog.tsx")).not.toContain(
      "variant=\"secondary\" onClick={() => onOpenChange(false)}"
    );

    const dialog = src("src/components/ui/dialog.tsx");
    const sheet = src("src/components/ui/sheet.tsx");
    expect(dialog).toContain("DialogPrimitive.Close");
    expect(sheet).toContain("DialogPrimitive.Close");

    for (const file of [
      "src/components/pages/KeywordsDiscoveryDialog.tsx",
      "src/components/SeoVisibilityReportModal.tsx",
      "src/components/SeoBaselineModal.tsx",
    ]) {
      expect(src(file)).not.toContain("<DialogClose");
      expect(src(file)).not.toContain("<SheetClose");
    }
  });

  it("uses responsive collapse classes and a no-overflow app frame", () => {
    const appShell = src("src/components/shell/AppShell.tsx");
    expect(appShell).toContain("overflow-x-clip");
    expect(appShell).toContain("min-w-0 flex-1");
    expect(appShell).toContain("md:hidden");

    expect(src("src/components/pages/DashboardPageClient.tsx")).toContain(
      "grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
    );
    expect(src("src/components/pages/GeoOverviewClient.tsx")).toContain(
      "lg:grid-cols-[minmax(0,280px)_1fr]"
    );
    expect(src("src/components/pages/TasksPageClient.tsx")).toContain(
      "lg:grid-cols-[220px_minmax(0,1fr)]"
    );
    expect(src("src/components/pages/ReportsGalleryClient.tsx")).toContain(
      "md:grid-cols-2 lg:grid-cols-3"
    );
    expect(src("src/components/shell/PublicHeader.tsx")).toContain("md:hidden");

    const css = src("src/app/globals.css");
    expect(css).toContain("*:focus-visible");
    expect(css).toContain("(pointer: coarse)");
    expect(css).toContain("min-height: 44px");
  });

  it("keeps 44px touch targets and live status in shared primitives", () => {
    const button = src("src/components/ui/button.tsx");
    expect(button).toContain("min-h-11");
    expect(button).toContain("focus-visible:ring-2");
    expect(src("src/components/ui/tabs.tsx")).toContain("min-h-11");

    const loading = src("src/components/data/LoadingState.tsx");
    expect(loading).toContain('role="status"');
    expect(loading).toContain('aria-live="polite"');
    expect(src("src/components/data/InlineAlert.tsx")).toContain("aria-live=");

    // The old opt-out utility was intentionally removed; no dead class names remain.
    for (const file of [
      "src/components/pages/GeoCompsetClient.tsx",
      "src/components/data/DataTable.tsx",
      "src/components/data/IssueTable.tsx",
      "src/components/ui/checkbox.tsx",
      "src/components/ui/switch.tsx",
      "src/components/ui/radio-group.tsx",
      "src/components/ui/dialog.tsx",
      "src/components/ui/sheet.tsx",
    ]) {
      expect(src(file)).not.toContain("tap-compact");
    }
  });

  it("labels metrics and separates imported GEO citations from on-page readiness", () => {
    for (const file of [
      "src/components/data/KpiTile.tsx",
      "src/components/data/MetricRow.tsx",
      "src/components/data/ScoreRing.tsx",
      "src/components/data/VitalsBar.tsx",
    ]) {
      expect(src(file)).toContain("ProvenanceBadge");
    }

    const geoOverview = src("src/components/pages/GeoOverviewClient.tsx");
    expect(geoOverview).toContain("not an AI engine citation-rate metric");
    expect(geoOverview).toContain("Imported citations only");

    const geoVisibility = src("src/components/pages/GeoVisibilityClient.tsx");
    expect(geoVisibility).toContain("does not estimate or fabricate citation share");

    const showcase = src("src/app/dev/ui/DevUiShowcase.tsx");
    expect(showcase).toContain("Component preview only");
    expect(showcase).toContain("must not be treated as active property data");
    expect(showcase).not.toContain("connected: true");
  });

  it("offers SignInRequired in every operator-only action surface", () => {
    for (const file of [
      "src/components/OperatorV4Console.tsx",
      "src/components/OperatorConsole.tsx",
      "src/components/AutoPilotModal.tsx",
      "src/components/SeoVisibilityReportModal.tsx",
      "src/components/tools/MetaTagGenerator.tsx",
      "src/components/pages/AiTrainingClient.tsx",
      "src/components/pages/TasksPageClient.tsx",
      "src/components/pages/KeywordsDiscoveryDialog.tsx",
      "src/components/pages/DashboardPageClient.tsx",
      "src/components/pages/AuditOverviewClient.tsx",
    ]) {
      expect(src(file)).toContain("SignInRequired");
    }
  });

  it("contains no hardcoded property names or obsolete third-party CTA copy", () => {
    const forbidden = [
      "Catbird",
      "Reitz",
      "The Curtis",
      "DoubleTree",
      "Hilton",
      "Marriott",
      "Hyatt",
      "IHG",
      "Semrush",
      "Ahrefs",
      "Google Drive",
      "docs.google.com",
      "pillowtop",
      "award-winning bistro",
      "Book a stay",
      "Acme",
    ];
    for (const file of [
      "src/components/LabsView.tsx",
      "src/components/Studio.tsx",
      "src/components/TemplateSelector.tsx",
      "src/components/ArchitectureContent.tsx",
      "src/components/GenerationProgressModal.tsx",
      "src/components/ReportResultCard.tsx",
      "src/components/SeoBaselineModal.tsx",
      "src/components/SeoVisibilityReportModal.tsx",
      "src/components/SetupStep.tsx",
      "src/components/pages/AiTrainingClient.tsx",
      "src/components/pages/GeoVisibilityClient.tsx",
      "src/components/pages/KeywordsImportDialog.tsx",
      "src/components/pages/ReportTypeClient.tsx",
    ]) {
      const contents = src(file);
      for (const token of forbidden) {
        expect(contents, `${file} must not contain ${token}`).not.toContain(token);
      }
    }
  });

  it("keeps the original lint-warning fixes memoized", () => {
    for (const file of [
      "src/components/pages/GeoOverviewClient.tsx",
      "src/components/pages/KeywordsPageClient.tsx",
      "src/components/pages/SearchConsoleClient.tsx",
    ]) {
      expect(src(file)).toContain("React.useMemo");
    }
  });
});
