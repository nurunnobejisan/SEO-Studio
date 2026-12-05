"use client";

import * as React from "react";
import { apiErrorMessage } from "@/lib/api";
import { downloadTextWithCountdown } from "@/lib/download-manager";
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/index";
import { InlineAlert } from "@/components/data/index";
import { FINAL_REPORT_STEPS } from "@/tasks/final-seo-geo-project-report/steps";
import { buildReferringDomainsSection, renderReferringDomainsSectionMarkdown } from "@/tasks/final-seo-geo-project-report/referringDomainsSection";
import type { ReferringDomainsRunOutput } from "@/tasks/semrush-referring-domains/types";

type LatestRuns = Record<string, { taskId: string; status: string; output?: Record<string, unknown> | null; createdAt: string }>;

export function FinalReportStepperDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeProperty: { id?: string; name: string; brand: string; city: string; state: string; url?: string };
  latestRuns: LatestRuns;
  onRefreshRuns: () => Promise<void>;
}) {
  const { open, onOpenChange, activeProperty, latestRuns, onRefreshRuns } = props;
  const [activeStep, setActiveStep] = React.useState("compile-deliverables");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [step1Result, setStep1Result] = React.useState<Record<string, unknown> | null>(null);

  const refRun = latestRuns["semrush-referring-domains"];
  const refOutput = (refRun?.status === "Done" ? (refRun.output as ReferringDomainsRunOutput | undefined) : null) ?? null;
  const refForProperty = refOutput && refOutput.propertyName?.trim().toLowerCase() === activeProperty.name?.trim().toLowerCase() ? refOutput : null;
  const step2Blocked = !refForProperty;
  const section = buildReferringDomainsSection(refForProperty);

  async function runStep1() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks/final-seo-geo-project-report/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          property: {
            name: activeProperty.name.trim(),
            brand: activeProperty.brand.trim() || "Independent",
            city: activeProperty.city.trim(),
            state: activeProperty.state.trim().toUpperCase(),
            ...(activeProperty.url?.trim() ? { url: activeProperty.url.trim() } : {}),
          },
          referringDomainsRun: refForProperty ?? undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: unknown; data?: Record<string, unknown> };
      if (!res.ok) throw new Error(apiErrorMessage(json) || "Final report failed.");
      setStep1Result((json.data as Record<string, unknown>) ?? null);
      await onRefreshRuns();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function downloadStep2() {
    const md = renderReferringDomainsSectionMarkdown(section);
    const safe = (activeProperty.name || "property").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
    downloadTextWithCountdown(`${safe} - Referring Domains Summary.md`, md, "text/markdown;charset=utf-8");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Final SEO/GEO Project Report</DialogTitle>
          <DialogDescription>Step-based report assembly. Step 1 keeps existing behavior.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 px-5 py-4 md:grid-cols-[240px_minmax(0,1fr)]">
          <ol className="space-y-2" aria-label="Report steps">
            {FINAL_REPORT_STEPS.map((step) => {
              const isActive = step.id === activeStep;
              const blocked = step.id === "referring-domains-backlink-summary" ? step2Blocked : false;
              const disabled = step.status === "coming_soon";
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    className={`w-full rounded-sm border px-3 py-2 text-left ${isActive ? "border-sidebar-active bg-sidebar-active text-sidebar-text" : "border-border bg-surface text-text"} ${disabled ? "opacity-60" : ""}`}
                    aria-disabled={disabled || blocked}
                    aria-current={isActive ? "step" : undefined}
                    onClick={() => {
                      if (disabled) return;
                      setActiveStep(step.id);
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-caption font-medium">Step {step.number}: {step.label}</span>
                      {step.status === "coming_soon" && <Badge variant="warning">Coming soon</Badge>}
                      {blocked && step.status === "ready" && <Badge variant="neutral">Blocked</Badge>}
                    </div>
                    <p className="mt-1 text-caption opacity-80">{step.description}</p>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="min-w-0 space-y-3">
            {error && <InlineAlert variant="error" title="Report step failed" description={error} />}

            {activeStep === "compile-deliverables" && (
              <div className="space-y-3">
                <p className="text-body text-text">Compiles the existing final SEO/GEO engagement report deliverable.</p>
                <div className="flex gap-2">
                  <Button variant="primary" loading={busy} onClick={() => void runStep1()}>Run Step 1</Button>
                </div>
                {step1Result && (
                  <div className="rounded-sm border border-border bg-surface-2 p-3 text-caption text-text">
                    <p><span className="text-text-muted">Overall score:</span> {String(step1Result.overallProjectScore ?? "")}</p>
                    <p className="mt-1 text-text-muted">Executive summary</p>
                    <p className="mt-1 whitespace-pre-wrap text-text">{String(step1Result.executiveSummary ?? "")}</p>
                  </div>
                )}
              </div>
            )}

            {activeStep === "referring-domains-backlink-summary" && (
              <div className="space-y-3">
                {step2Blocked ? (
                  <InlineAlert variant="warning" title="Step 2 blocked" description="Run the Referring Domains Converter for the selected property first. Step 2 stays blocked until that completed run exists." />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={section.validityChecked ? "success" : "warning"}>{section.validityChecked ? "Validity checked" : "Validity not checked"}</Badge>
                      <span className="text-caption text-text-muted">{section.note}</span>
                    </div>
                    <div className="rounded-sm border border-border bg-surface p-4">
                      <h3 className="text-base font-semibold text-text">{section.title}</h3>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                          ["Referring domains", section.totalKept],
                          ["Avg. ascore", section.avgAscore],
                          ["Domains with ascore 30+", section.ascore30Plus],
                          ["Removed as invalid", section.removedInvalid],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="rounded-sm border border-border bg-surface-2 p-3">
                            <div className="text-2xl font-semibold text-text">{value ?? "Data not provided"}</div>
                            <div className="mt-1 text-caption uppercase tracking-wide text-text-muted">{label}</div>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4">
                        <p className="text-caption font-medium text-text">Domains by ascore band [referring-domains]</p>
                        <div className="mt-2 space-y-2">
                          {section.bands.map((band, i) => {
                            const max = Math.max(1, ...section.bands.map((b) => b.count ?? 0));
                            const value = band.count ?? 0;
                            const width = `${Math.round((value / max) * 100)}%`;
                            // Spec colors: lime A3E635 (highest band), sky 38BDF8 (others).
                            const lime = "#" + "A3E635";
                            const sky = "#" + "38BDF8";
                            const color = i === section.bands.length - 1 ? lime : sky;
                            return (
                              <div key={band.label} className="grid grid-cols-[72px_1fr_40px] items-center gap-2 text-caption">
                                <span className="text-text-muted">{band.label}</span>
                                <div className="h-4 rounded-sm bg-surface-2">
                                  <div className="h-4 rounded-sm" style={{ width, backgroundColor: color }} aria-label={`${band.label}: ${value}`} />
                                </div>
                                <span className="nums text-text">{value}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-4 overflow-x-auto">
                        <p className="text-caption font-medium text-text">Top 10 domains by ascore [referring-domains]</p>
                        <table className="mt-2 w-full border-collapse text-caption">
                          <thead>
                            <tr className="bg-surface-2 text-left text-text-muted">
                              {['Domain','Ascore','Backlinks','First seen','Last seen'].map((h) => <th key={h} className="border border-border px-2 py-1.5 font-medium">{h}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {section.topDomains.map((row) => (
                              <tr key={row.domain}>
                                <td className="border border-border px-2 py-1.5 text-text">{row.domain}</td>
                                <td className="border border-border px-2 py-1.5 nums text-text">{row.ascore}</td>
                                <td className="border border-border px-2 py-1.5 nums text-text">{row.backlinks}</td>
                                <td className="border border-border px-2 py-1.5 nums text-text">{row.firstSeen}</td>
                                <td className="border border-border px-2 py-1.5 nums text-text">{row.lastSeen}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="secondary" onClick={downloadStep2}>Download Step 2 summary (.md)</Button>
                    </div>
                  </>
                )}
              </div>
            )}

            {FINAL_REPORT_STEPS.filter((s) => s.status === "coming_soon").some((s) => s.id === activeStep) && (
              <InlineAlert variant="notice" title="Coming soon" description="This step is planned. It is visible in the stepper but does not run yet." />
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
