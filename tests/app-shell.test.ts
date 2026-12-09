import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { resolveBreadcrumbs, resolveSectionFromPath, NAV_SECTIONS } from "../src/components/shell/nav-config";
import { SiteFooter } from "../src/components/SiteFooter";
import { TooltipProvider } from "../src/components/ui/tooltip";

describe("Phase 1 — AppShell routing, breadcrumbs, and public footer", () => {
  it("resolves section IDs and breadcrumbs for every top-level route", () => {
    expect(resolveSectionFromPath("/")).toBe("overview");
    expect(resolveSectionFromPath("/overview")).toBe("overview");
    expect(resolveSectionFromPath("/audit/issues")).toBe("my-site");
    expect(resolveSectionFromPath("/search-console")).toBe("my-site");
    expect(resolveSectionFromPath("/keywords/matrix")).toBe("research");
    expect(resolveSectionFromPath("/content")).toBe("research");
    expect(resolveSectionFromPath("/geo/compset")).toBe("visibility");
    expect(resolveSectionFromPath("/tasks")).toBe("ai-tools");
    expect(resolveSectionFromPath("/reports/pptx")).toBe("ai-tools");
    expect(resolveSectionFromPath("/settings/ai-training")).toBe("settings");
    expect(resolveSectionFromPath("/operator")).toBe("settings");
    expect(resolveBreadcrumbs("/operator").map((b) => b.label)).toEqual(["Settings", "Operator Loop"]);

    expect(resolveBreadcrumbs("/audit/issues").map((b) => b.label)).toEqual([
      "Website Audit",
      "Issue Report",
    ]);
    expect(resolveBreadcrumbs("/reports/memo").map((b) => b.label)).toEqual([
      "Reports",
      "MEMO",
    ]);
    expect(resolveBreadcrumbs("/tools/meta-tags").map((b) => b.label)).toEqual([
      "Free Tools",
      "Meta Tag Generator",
    ]);
    expect(resolveSectionFromPath("/tools/schema")).toBe("overview");
  });

  it("includes Free Tools group in Overview without devOnly restriction", () => {
    const overview = NAV_SECTIONS.find((s) => s.id === "overview");
    const freeTools = overview?.groups.find((g) => g.label === "Free Tools");
    expect(freeTools).toBeDefined();
    expect(freeTools?.items.map((i) => i.href)).toEqual([
      "/tools/meta-tags",
      "/tools/text-counter",
      "/tools/quick-audit",
      "/tools/schema",
    ]);
    expect(freeTools?.items.every((i) => !i.devOnly)).toBe(true);
  });

  it("links the v4 Operator Loop from Settings without devOnly restriction", () => {
    const settings = NAV_SECTIONS.find((s) => s.id === "settings");
    const item = settings?.groups.flatMap((g) => g.items).find((i) => i.href === "/operator");
    expect(item).toMatchObject({ label: "Operator Loop", href: "/operator" });
    expect(item?.devOnly).toBeFalsy();
  });

  it("includes every main rail section", () => {
    expect(NAV_SECTIONS.map((s) => s.id)).toEqual([
      "overview",
      "research",
      "visibility",
      "my-site",
      "ai-tools",
      "settings",
    ]);
  });

  it("keeps the previous SEO Studio routes visible beside OpenSEO modules", () => {
    const hrefs = NAV_SECTIONS.flatMap((section) =>
      section.groups.flatMap((group) => group.items.map((item) => item.href))
    );
    expect(hrefs).toEqual(expect.arrayContaining([
      "/overview",
      "/audit",
      "/audit/headings",
      "/keywords",
      "/keywords/matrix",
      "/content",
      "/geo",
      "/geo/search-everywhere",
      "/tasks",
      "/reports/pptx",
      "/operator",
      "/extension",
    ]));
  });

  it("renders unified public footer with single product name and owner credit", () => {
    const html = renderToStaticMarkup(
      createElement(TooltipProvider, null, createElement(SiteFooter))
    );
    expect(html).toContain("SEO &amp; GEO Studio");
    expect(html).toContain("Nurunnobe Jisan");
    expect(html).not.toContain(">SJ<");
  });
});
