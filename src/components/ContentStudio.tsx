"use client";

import { useMemo, useState } from "react";
import { apiErrorMessage, apiFetch } from "@/lib/api";
import {
  isHalfAndHalfEligible,
  keywordForSection,
  SECTION_RULES,
} from "@/config/hilton-rules";
import { parseDiffSegments, validateSection } from "@/lib/hilton-validator";
import {
  buildStudioCapture,
  captureTrainingTriple,
  type StudioCaptureSection,
} from "@/lib/training-capture";
import type { MatrixRow, Property } from "@/lib/types";
import { DEFAULT_PACK_ID, getPackMeta } from "@/packs/catalog";
import { Button, Spinner } from "@/components/ui/index";
import { PanelCard as Card } from "@/components/data/index";
import { TrainingCaptureCard } from "./TrainingCaptureCard";

type SectionId = keyof typeof SECTION_RULES;

const EDITABLE_SECTIONS: SectionId[] = [
  "home-headline",
  "home-description",
  "usp-callout",
  "location",
  "dining-main",
  "dining-outlet",
  "rooms",
  "suites",
  "events",
];

interface Props {
  property: Property;
  onPropertyChange: (p: Property) => void;
  matrix: MatrixRow[];
  runId: string | null;
}

function DiffPreview({ text }: { text: string }) {
  const segments = parseDiffSegments(text);
  if (!text.trim()) return <span className="italic text-text-muted">No proposed copy yet.</span>;
  return (
    <div className="whitespace-pre-wrap text-body leading-relaxed text-text">
      {segments.map((seg, i) => {
        if (seg.kind === "added") {
          return (
            <strong key={i} className="rounded-sm bg-success-soft px-1 font-semibold text-success-fg">
              {seg.text}
            </strong>
          );
        }
        if (seg.kind === "removed") {
          return (
            <del key={i} className="guardrail-underline-pulse rounded-sm bg-error-soft px-1 text-error-fg line-through">
              {seg.text}
            </del>
          );
        }
        return <span key={i}>{seg.text}</span>;
      })}
    </div>
  );
}

export function ContentStudio({ property, onPropertyChange, matrix, runId }: Props) {
  const [demandGenerators, setDemandGenerators] = useState(property.notes ?? "");
  const [usp1, setUsp1] = useState("");
  const [usp2, setUsp2] = useState("");
  const [liveCopy, setLiveCopy] = useState<Record<string, string>>({});
  const [proposedCopy, setProposedCopy] = useState<Record<string, string>>({});
  const [grandfatheredOutlet, setGrandfatheredOutlet] = useState(false);
  const [editingProposed, setEditingProposed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<{
    docUrl: string | null;
    warning?: string | null;
    strippedCount?: number;
  } | null>(null);
  // Expert-in-the-loop capture: keep the raw AI draft so an operator edit is
  // distinguishable from model output, and let each section be accepted/rejected.
  const [aiDraft, setAiDraft] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});

  const usps = useMemo(() => [usp1, usp2].map((u) => u.trim()).filter(Boolean), [usp1, usp2]);
  const activePack = useMemo(() => getPackMeta(DEFAULT_PACK_ID) ?? getPackMeta("hotel"), []);
  const packName = activePack?.name ?? "Active pack";
  const propertyLabel = property.name?.trim() || property.brand?.trim() || "Property";
  const halfAndHalf = isHalfAndHalfEligible(property.brand);
  const copyStatusId = "content-studio-status";

  async function handleGenerate() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/generate-hc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runId: runId ?? undefined,
          property,
          matrix: matrix.map((m) => ({
            pageId: m.pageId,
            path: m.path,
            title: m.title,
            primary: m.primary ? { keyword: m.primary.keyword, volume: m.primary.volume, kd: m.primary.kd } : null,
            secondary: m.secondary ? { keyword: m.secondary.keyword, volume: m.secondary.volume, kd: m.secondary.kd } : null,
          })),
          discoveryNotes: { demandGenerators, usps },
          liveCopy,
          grandfatheredOutlet,
          generateDoc: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(apiErrorMessage(data) || "Content generation failed");
      const generated: Record<string, string> = data.sections ?? {};
      setProposedCopy(generated);
      setAiDraft({ ...generated });
      setAccepted((prev) => {
        const next = { ...prev };
        for (const id of EDITABLE_SECTIONS) {
          if ((generated[id] ?? "").trim()) next[id] = next[id] ?? true;
        }
        return next;
      });
      setDocResult({
        docUrl: data.docUrl ?? null,
        warning: data.googleWarning ?? null,
        strippedCount: data.strippedInstructionsCount ?? 0,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const captureSections = useMemo<StudioCaptureSection[]>(() => {
    return EDITABLE_SECTIONS.map((sectionId) => {
      const rule = SECTION_RULES[sectionId];
      const keyword = keywordForSection(sectionId, matrix);
      const current = liveCopy[sectionId] ?? "";
      const proposed = proposedCopy[sectionId] ?? "";
      const check = validateSection({
        sectionId,
        text: proposed || current,
        keyword,
        usps,
        brand: property.brand,
        grandfathered: grandfatheredOutlet,
      });
      return {
        sectionId,
        label: rule.label,
        targetKeyword: keyword ?? null,
        accepted: accepted[sectionId] ?? proposed.trim().length > 0,
        liveCopy: current,
        aiDraft: aiDraft[sectionId] ?? "",
        finalCopy: proposed,
        charCount: check.charCount,
        limitLabel: check.limitLabel,
        overLimit: check.overLimit,
        valid: check.valid,
        keywordPresent: check.keywordPresent,
        violations: check.violations,
      };
    });
  }, [liveCopy, proposedCopy, aiDraft, accepted, matrix, property.brand, grandfatheredOutlet, usps]);

  const capturePayload = useMemo(
    () =>
      buildStudioCapture({
        property: {
          name: property.name,
          url: property.url ?? "",
          brand: property.brand,
          city: property.city,
          state: property.state,
        },
        sections: captureSections,
      }),
    [captureSections, property.name, property.url, property.brand, property.city, property.state],
  );

  const acceptedCount = capturePayload?.expertFix.accepted.length ?? 0;
  const editedCount = capturePayload?.expertFix.edited.length ?? 0;
  const hasPropertyUrl = Boolean(property.url?.trim());

  async function captureContent() {
    const url = property.url?.trim() ?? "";
    if (!capturePayload || !url) {
      throw new Error("Nothing to capture yet — add the property URL and accept some sections.");
    }
    return captureTrainingTriple({
      url,
      audit: capturePayload.audit,
      expertFix: capturePayload.expertFix,
      consent: true,
      tosAccepted: true,
      // Derived from operator-supplied copy, not a live crawl.
      provenance: "estimated",
    });
  }

  return (
    <div className="space-y-6">
      <div id={copyStatusId} role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {busy ? "Generating content." : error ? `Error: ${error}` : docResult?.docUrl ? "Content draft ready." : ""}
      </div>
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-body text-red-700">{error}</div>
      )}

      <Card
        title={`4. ${propertyLabel} Content Studio`}
        subtitle={`Inherits approved Stage 1 keywords, applies ${packName} rules, and outputs diff-marked local copy drafts.`}
        actions={
          <Button onClick={handleGenerate} disabled={busy} className="min-h-11 px-4">
            {busy ? <Spinner /> : null}
            Generate Draft Copy
          </Button>
        }
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <div className="md:col-span-2">
            <label className="label" htmlFor="content-studio-brand">Brand / vertical profile</label>
            <input
              id="content-studio-brand"
              className="input min-h-11"
              aria-describedby="content-studio-brand-help"
              value={property.brand ?? ""}
              placeholder="Enter the brand for this property"
              onChange={(e) => onPropertyChange({ ...property, brand: e.target.value })}
            />
            <div id="content-studio-brand-help" className="mt-1.5 flex items-center gap-2 text-caption">
              <span className="text-slate-500">Pack-specific format eligibility:</span>
              <span
                className={`rounded-full px-2 py-0.5 font-semibold ${
                  halfAndHalf ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                }`}
              >
                {halfAndHalf ? "Yes" : "No"}
              </span>
            </div>
            <p className="mt-1 text-caption text-slate-500">Active pack: {packName}.</p>
          </div>

          <div className="md:col-span-2">
            <label className="label" htmlFor="content-studio-usp1">USP #1 (Required for Dining &amp; Rooms)</label>
            <input
              id="content-studio-usp1"
              className="input min-h-11"
              value={usp1}
              onChange={(e) => setUsp1(e.target.value)}
              placeholder="e.g. Rooftop cocktail bar overlooking downtown"
            />
          </div>

          <div className="md:col-span-2">
            <label className="label" htmlFor="content-studio-usp2">USP #2 (Required for Dining &amp; Rooms)</label>
            <input
              id="content-studio-usp2"
              className="input min-h-11"
              value={usp2}
              onChange={(e) => setUsp2(e.target.value)}
              placeholder="e.g. Steps from University of Florida campus"
            />
          </div>

          <div className="md:col-span-6">
            <label className="label" htmlFor="content-studio-notes">Discovery Notes (Demand Generators &amp; Property Context)</label>
            <textarea
              id="content-studio-notes"
              className="input min-h-[72px]"
              value={demandGenerators}
              onChange={(e) => setDemandGenerators(e.target.value)}
              placeholder="Nearby hospitals, universities, stadiums, corporate offices, dining concepts, renovations…"
            />
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-caption font-semibold uppercase tracking-wide text-slate-500">
            Inherited Approved Keywords ({matrix.length} pages)
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {matrix.map((m) => (
              <span key={m.pageId} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-caption">
                <strong className="text-slate-700">{m.title}:</strong>{" "}
                <span className="text-hilton">{m.primary?.keyword ?? "—"}</span>
              </span>
            ))}
          </div>
        </div>

        {docResult && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-body" role="status" aria-live="polite">
            {docResult.docUrl ? (
              <>
                <span className="text-emerald-900">
                  Local diff-marked copy draft ready
                  {docResult.strippedCount ? ` (removed ${docResult.strippedCount} instruction blocks)` : ""}.
                  {docResult.docUrl ? " An external draft document is also available." : ""}
                </span>
                <a
                  href={docResult.docUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center rounded-md bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                >
                  Open draft document
                </a>
              </>
            ) : (
              <span className="text-amber-800">{docResult.warning || "Copy generated as local diff-marked draft."}</span>
            )}
          </div>
        )}
      </Card>

      {EDITABLE_SECTIONS.map((sectionId) => {
        const rule = SECTION_RULES[sectionId];
        const keyword = keywordForSection(sectionId, matrix);
        const current = liveCopy[sectionId] ?? "";
        const proposed = proposedCopy[sectionId] ?? "";
        const check = validateSection({
          sectionId,
          text: proposed || current,
          keyword,
          usps,
          brand: property.brand,
          grandfathered: grandfatheredOutlet,
        });

        return (
          <Card
            key={sectionId}
            title={
              <div className="flex flex-wrap items-center gap-2">
                <span>{rule.label}</span>
                {keyword && (
                  <span className="rounded-full bg-hilton-light px-2.5 py-0.5 text-caption font-medium text-hilton">
                    Target: {keyword}
                  </span>
                )}
              </div>
            }
            subtitle={rule.notes}
            actions={
              <div className="flex items-center gap-2">
                {sectionId === "dining-outlet" && (
                  <label className="flex min-h-11 items-center gap-2 text-caption text-slate-600" htmlFor={`grandfathered-${sectionId}`}>
                    <input
                      id={`grandfathered-${sectionId}`}
                      type="checkbox"
                      className="h-4 w-4 accent-emerald-600"
                      checked={grandfatheredOutlet}
                      onChange={(e) => setGrandfatheredOutlet(e.target.checked)}
                    />
                    Grandfathered (400 chars)
                  </label>
                )}
                {proposed && (
                  <label
                    className="flex min-h-11 items-center gap-2 text-caption text-slate-600"
                    htmlFor={`capture-${sectionId}`}
                    title="Include this section in the training capture"
                  >
                    <input
                      id={`capture-${sectionId}`}
                      type="checkbox"
                      className="h-4 w-4 accent-emerald-600"
                      checked={accepted[sectionId] ?? true}
                      onChange={(e) => setAccepted({ ...accepted, [sectionId]: e.target.checked })}
                    />
                    Capture
                  </label>
                )}
                <span
                  id={`${sectionId}-char-count`}
                  className={`rounded-full px-2.5 py-0.5 text-caption font-semibold tabular-nums ${
                    check.overLimit
                      ? "bg-red-100 text-red-700"
                      : check.charCount > 0
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {check.charCount} chars · {check.limitLabel}
                </span>
              </div>
            }
          >
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label className="label" htmlFor={`live-copy-${sectionId}`}>Current Live Copy</label>
                <textarea
                  id={`live-copy-${sectionId}`}
                  className="input min-h-[110px]"
                  value={current}
                  onChange={(e) => setLiveCopy({ ...liveCopy, [sectionId]: e.target.value })}
                  placeholder={`Paste existing live ${rule.label} copy…`}
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="label mb-0" htmlFor={`proposed-copy-${sectionId}`}>Proposed Diff Copy (**additions**, ~~removals~~)</label>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center rounded px-2 text-caption text-hilton hover:underline focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                    aria-controls={`proposed-copy-${sectionId}`}
                    aria-pressed={!!editingProposed[sectionId]}
                    onClick={() =>
                      setEditingProposed({ ...editingProposed, [sectionId]: !editingProposed[sectionId] })
                    }
                  >
                    {editingProposed[sectionId] ? "View diff" : "Edit raw"}
                  </button>
                </div>

                {editingProposed[sectionId] ? (
                  <textarea
                    id={`proposed-copy-${sectionId}`}
                    className="input min-h-[110px] font-mono text-caption"
                    aria-describedby={`${sectionId}-char-count`}
                    value={proposed}
                    onChange={(e) => setProposedCopy({ ...proposedCopy, [sectionId]: e.target.value })}
                  />
                ) : (
                  <div
                    id={`proposed-copy-${sectionId}`}
                    className="min-h-[110px] rounded-md border border-border bg-surface-2 p-3"
                    aria-describedby={`${sectionId}-char-count`}
                    role="status"
                    aria-live="polite"
                  >
                    <DiffPreview text={proposed} />
                  </div>
                )}

                {proposed && !check.valid && (
                  <ul className="mt-2 space-y-1 rounded-sm border border-error/30 bg-error-soft/50 p-2.5 text-caption text-error-fg">
                    {check.violations.map((v, i) => (
                      <li key={i} className="guardrail-underline-pulse inline-block mr-3">• {v}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Card>
        );
      })}

      <TrainingCaptureCard
        title="Training capture (expert-in-the-loop)"
        subtitle="Contribute the sections you accepted and edited to the SEO Studio/GEO training set. Only accepted sections with copy are sent, and nothing is captured automatically."
        stats={[
          { label: "Accepted sections", value: acceptedCount },
          { label: "Edited vs AI draft", value: editedCount },
          { label: "Property URL", value: property.url?.trim() || "not set" },
        ]}
        note="The audit records the measured per-section checks (character limits, keyword presence, violations) and the AI draft; the expert fix is your final accepted copy. Metrics you have not supplied are never asserted."
        disabledReason={hasPropertyUrl ? null : "Add the property URL above to enable capture."}
        disabled={acceptedCount === 0}
        onCapture={captureContent}
      />
    </div>
  );
}

