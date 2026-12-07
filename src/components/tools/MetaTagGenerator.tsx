"use client";

import * as React from "react";
import { Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { InlineAlert, PageHeader, PanelCard, StatusIcon } from "@/components/data/index";
import { RollingNumber, Spotlight } from "@/components/motion";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
  Button,
  Input,
  SelectField,
  SelectItem,
  Textarea,
} from "@/components/ui/index";
import {
  analyzeMetaTags,
  type HreflangRow,
  type MetaLanguageVariant,
  type MetaTagInput,
  type RobotsFollowDirective,
  type RobotsIndexDirective,
  type TwitterCardType,
} from "@/core/tools/meta-tags";
import { META_DESC_PIXEL_LIMIT, TITLE_PIXEL_LIMIT } from "@/engine/pixelCalculator";
import { apiFetch } from "@/lib/api";
import { MOTION_SPRINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";
import { ToolOutputActions } from "./ToolActions";

interface SuggestedMetaOption {
  text: string;
  charCount: number;
  pixelWidth: number;
  status: "Optimal" | "Warning" | "Over Budget";
}

function PixelBudgetBar({
  label,
  pixelWidth,
  limitPx,
  charCount,
  status,
}: {
  label: string;
  pixelWidth: number;
  limitPx: number;
  charCount: number;
  status: "Optimal" | "Warning" | "Over Budget";
}) {
  const prefersReduced = useReducedMotion();
  const pct = Math.min(100, Math.round((pixelWidth / limitPx) * 100));
  const barTone =
    status === "Over Budget"
      ? "bg-error"
      : status === "Warning"
        ? "bg-warning"
        : "bg-success";
  const badgeVariant =
    status === "Over Budget" ? "error" : status === "Warning" ? "warning" : "success";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
        <span className="font-medium text-text">{label}</span>
        <div className="flex items-center gap-2">
          <span className="nums text-text-muted">
            {charCount} chars ·{" "}
            <RollingNumber value={pixelWidth} className="font-semibold text-text" /> / {limitPx} px
          </span>
          <Badge variant={badgeVariant} dot>
            {status}
          </Badge>
        </div>
      </div>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-[90%] z-10 w-px bg-border"
        />
        <motion.div
          className={cn("h-full origin-left rounded-full transition-colors duration-component", barTone)}
          initial={false}
          animate={{ scaleX: pct / 100 }}
          transition={prefersReduced ? { duration: 0.05 } : MOTION_SPRINGS.interactive}
        />
      </div>
    </div>
  );
}

function buildPrefillTitle(name: string, city: string, state: string): string {
  const cleanName = name.trim();
  const loc = [city.trim(), state.trim()].filter(Boolean).join(", ");
  if (!cleanName) return "";
  return loc ? `${cleanName} | Hotel in ${loc}` : cleanName;
}

export function MetaTagGenerator() {
  const { activeProperty, aiStatus } = useWorkspace();

  const [form, setForm] = React.useState<MetaTagInput>({
    title: "",
    description: "",
    canonicalUrl: "",
    robotsIndex: "index",
    robotsFollow: "follow",
    ogTitle: "",
    ogDescription: "",
    ogImage: "",
    ogType: "website",
    twitterCard: "summary_large_image",
    hreflangRows: [],
  });
  const [touched, setTouched] = React.useState(false);
  const [showVariants, setShowVariants] = React.useState(false);

  const [suggestLoading, setSuggestLoading] = React.useState(false);
  const [suggestError, setSuggestError] = React.useState<string | null>(null);
  const [suggestions, setSuggestions] = React.useState<SuggestedMetaOption[]>([]);

  const applyActiveProperty = React.useCallback(
    (force: boolean = false) => {
      if (!activeProperty.name && !activeProperty.url) return;
      if (touched && !force) return;
      const suggestedTitle = buildPrefillTitle(
        activeProperty.name,
        activeProperty.city,
        activeProperty.state
      );
      setForm((prev) => ({
        ...prev,
        title: force || !prev.title ? suggestedTitle : prev.title,
        canonicalUrl: force || !prev.canonicalUrl ? activeProperty.url : prev.canonicalUrl,
        ogTitle: force || !prev.ogTitle ? suggestedTitle : prev.ogTitle,
      }));
    },
    [activeProperty.city, activeProperty.name, activeProperty.state, activeProperty.url, touched]
  );

  React.useEffect(() => {
    applyActiveProperty(false);
  }, [applyActiveProperty]);

  const updateField = <K extends keyof MetaTagInput>(key: K, value: MetaTagInput[K]) => {
    setTouched(true);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const addHreflangRow = () => {
    setTouched(true);
    setForm((prev) => ({
      ...prev,
      hreflangRows: [...prev.hreflangRows, { lang: "en-US", url: prev.canonicalUrl || "" }],
    }));
  };

  const updateHreflangRow = (index: number, patch: Partial<HreflangRow>) => {
    setTouched(true);
    setForm((prev) => ({
      ...prev,
      hreflangRows: prev.hreflangRows.map((row, idx) =>
        idx === index ? { ...row, ...patch } : row
      ),
    }));
  };

  const removeHreflangRow = (index: number) => {
    setTouched(true);
    setForm((prev) => ({
      ...prev,
      hreflangRows: prev.hreflangRows.filter((_, idx) => idx !== index),
    }));
  };

  /** Opt-in locale rows: operator types copy; nothing is translated or published. */
  const addVariant = () => {
    setTouched(true);
    setShowVariants(true);
    setForm((prev) => ({
      ...prev,
      languageVariants: [
        ...(prev.languageVariants ?? []),
        { lang: "bn", title: "", description: "", url: "" },
      ],
    }));
  };

  const updateVariant = (index: number, patch: Partial<MetaLanguageVariant>) => {
    setTouched(true);
    setForm((prev) => ({
      ...prev,
      languageVariants: (prev.languageVariants ?? []).map((variant, idx) =>
        idx === index ? { ...variant, ...patch } : variant
      ),
    }));
  };

  const removeVariant = (index: number) => {
    setTouched(true);
    setForm((prev) => ({
      ...prev,
      languageVariants: (prev.languageVariants ?? []).filter((_, idx) => idx !== index),
    }));
  };

  const analysis = React.useMemo(
    () =>
      analyzeMetaTags(form, {
        brandName: activeProperty.brand,
        propertyName: activeProperty.name,
      }),
    [form, activeProperty.brand, activeProperty.name]
  );

  async function handleSuggestDescription() {
    if (aiStatus.state !== "ready") return;
    if (!form.title.trim()) {
      setSuggestError("Enter a page title first so suggestions stay grounded.");
      return;
    }

    setSuggestLoading(true);
    setSuggestError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);

    try {
      const res = await apiFetch("/api/tools/meta-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          title: form.title.trim(),
          currentDescription: form.description.trim() || undefined,
          propertyName: activeProperty.name || undefined,
          brand: activeProperty.brand || undefined,
          city: activeProperty.city || undefined,
          state: activeProperty.state || undefined,
          url: form.canonicalUrl.trim() || activeProperty.url || undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        suggestions?: SuggestedMetaOption[];
        error?: unknown;
      };
      if (!res.ok) {
        setSuggestError("AI unavailable");
        return;
      }


      if (!Array.isArray(data.suggestions) || data.suggestions.length === 0) {
        setSuggestError("AI unavailable");
        return;
      }
      setSuggestions(data.suggestions);
    } catch {
      setSuggestError("AI unavailable");
    } finally {
      clearTimeout(timeoutId);
      setSuggestLoading(false);
    }
  }

  const hasProperty = Boolean(activeProperty.name.trim() || activeProperty.url.trim());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meta Tag Generator"
        description="Validate 580px / 920px SERP pixel budgets, preview Google snippets, and export escaped <head> HTML."
                meta={<Badge variant="brand">Deterministic · Free</Badge>}
        primaryAction={
          hasProperty ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setTouched(false);
                applyActiveProperty(true);
              }}
              icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Fill from {activeProperty.name || "property"}
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Left: Form Inputs */}
        <div className="space-y-5">
          <PanelCard
            title="Core Search Metadata"
            subtitle="Live Arial/Roboto SERP pixel widths calculated via pixelCalculator."
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Input
                  label="Title Tag"
                  placeholder="The Nines Portland | Luxury Hotel in Portland, OR"
                  value={form.title}
                  onChange={(e) => updateField("title", e.target.value)}
                />
                <PixelBudgetBar
                  label="Desktop Title Width"
                  pixelWidth={analysis.titlePixel.pixelWidth}
                  limitPx={TITLE_PIXEL_LIMIT}
                  charCount={analysis.titleLength}
                  status={analysis.titlePixel.status}
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="meta-description-input"
                    className="text-caption font-medium text-text-muted"
                  >
                    Meta Description
                  </label>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={aiStatus.state !== "ready" || suggestLoading}
                    loading={suggestLoading}
                    onClick={() => void handleSuggestDescription()}
                    icon={<Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />}
                    title={
                      aiStatus.state !== "ready"
                        ? "Requires a configured AI provider"
                        : "Generate 3 grounded meta description options"
                    }
                  >
                    Suggest meta description
                  </Button>
                </div>
                <Textarea
                  id="meta-description-input"
                  rows={3}
                  placeholder="Book direct at The Nines in downtown Portland, OR. Explore rooms, dining, and event spaces near Pioneer Courthouse Square."
                  value={form.description}
                  onChange={(e) => updateField("description", e.target.value)}
                />
                <PixelBudgetBar
                  label="Meta Description Width"
                  pixelWidth={analysis.descPixel.pixelWidth}
                  limitPx={META_DESC_PIXEL_LIMIT}
                  charCount={analysis.descLength}
                  status={analysis.descPixel.status}
                />

                {suggestError && (
                  <InlineAlert variant="warning" title={suggestError} />
                )}

                {suggestions.length > 0 && (
                  <div className="space-y-2 rounded border border-border bg-surface-2 p-3">
                    <p className="text-caption font-medium text-text">
                      AI Suggestions (server-scored with pixelCalculator)
                    </p>
                    <div className="space-y-2">
                      {suggestions.map((opt, idx) => (
                        <button
                          key={`${idx}-${opt.text}`}
                          type="button"
                          onClick={() => updateField("description", opt.text)}
                          className="w-full rounded-sm border border-border bg-surface p-2.5 text-left transition-colors hover:border-brand"
                        >
                          <p className="text-body text-text">{opt.text}</p>
                          <p className="mt-1 nums text-caption text-text-muted">
                            {opt.charCount} chars · {opt.pixelWidth}px ({opt.status}) — click to apply
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <Input
                label="Canonical URL"
                type="url"
                placeholder="https://www.example.com/"
                value={form.canonicalUrl}
                onChange={(e) => updateField("canonicalUrl", e.target.value)}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  label="Robots Indexing"
                  value={form.robotsIndex}
                  onValueChange={(v) => updateField("robotsIndex", v as RobotsIndexDirective)}
                >
                  <SelectItem value="index">index</SelectItem>
                  <SelectItem value="noindex">noindex</SelectItem>
                </SelectField>
                <SelectField
                  label="Robots Link Following"
                  value={form.robotsFollow}
                  onValueChange={(v) => updateField("robotsFollow", v as RobotsFollowDirective)}
                >
                  <SelectItem value="follow">follow</SelectItem>
                  <SelectItem value="nofollow">nofollow</SelectItem>
                </SelectField>
              </div>
            </div>
          </PanelCard>

          <PanelCard
            title="Open Graph, Twitter & Hreflang"
            subtitle="Leave OG title/description blank to inherit from Title and Meta Description."
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  label="og:type"
                  value={form.ogType}
                  onValueChange={(v) => updateField("ogType", v)}
                >
                  <SelectItem value="website">website</SelectItem>
                  <SelectItem value="article">article</SelectItem>
                  <SelectItem value="hotel">hotel</SelectItem>
                  <SelectItem value="product">product</SelectItem>
                </SelectField>
                <SelectField
                  label="twitter:card"
                  value={form.twitterCard}
                  onValueChange={(v) => updateField("twitterCard", v as TwitterCardType)}
                >
                  <SelectItem value="summary_large_image">summary_large_image</SelectItem>
                  <SelectItem value="summary">summary</SelectItem>
                </SelectField>
              </div>

              <Input
                label="og:title (optional override)"
                placeholder="Inherits Title Tag when blank"
                value={form.ogTitle}
                onChange={(e) => updateField("ogTitle", e.target.value)}
              />
              <Textarea
                label="og:description (optional override)"
                rows={2}
                placeholder="Inherits Meta Description when blank"
                value={form.ogDescription}
                onChange={(e) => updateField("ogDescription", e.target.value)}
              />
              <Input
                label="og:image (absolute URL)"
                type="url"
                placeholder="https://www.example.com/images/hero.jpg"
                value={form.ogImage}
                onChange={(e) => updateField("ogImage", e.target.value)}
              />

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-caption font-medium text-text-muted">
                    Hreflang Alternates (optional)
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={addHreflangRow}
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Add hreflang
                  </Button>
                </div>

                {form.hreflangRows.map((row, index) => (
                  <div key={index} className="grid grid-cols-[120px_1fr_auto] items-end gap-2">
                    <Input
                      label={index === 0 ? "Locale" : undefined}
                      aria-label={`Hreflang code ${index + 1}`}
                      placeholder="en-US"
                      value={row.lang}
                      onChange={(e) => updateHreflangRow(index, { lang: e.target.value })}
                    />
                    <Input
                      label={index === 0 ? "Alternate URL" : undefined}
                      aria-label={`Hreflang URL ${index + 1}`}
                      type="url"
                      placeholder="https://www.example.com/es/"
                      value={row.url}
                      onChange={(e) => updateHreflangRow(index, { url: e.target.value })}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove hreflang row ${index + 1}`}
                      onClick={() => removeHreflangRow(index)}
                    >
                      <Trash2 className="h-4 w-4 text-text-muted" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-caption font-medium text-text-muted">
                    Language variants (opt-in, operator-authored)
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowVariants((value) => !value)}
                  >
                    {showVariants ? "Hide language variants" : "Show language variants"}
                  </Button>
                </div>
                {showVariants && (
                  <div className="space-y-3">
                    <p className="text-caption text-text-muted">
                      Use BCP-47 (en, bn, bn-Latn). Copy is measured with the same fixed pixel
                      budget; nothing is translated or published automatically.
                    </p>
                    {(form.languageVariants ?? []).map((variant, index) => {
                      const check = analysis.variantChecks[index];
                      return (
                        <div
                          key={index}
                          className="space-y-2 rounded-sm border border-border bg-surface-2/50 p-3"
                        >
                          <div className="grid grid-cols-[120px_1fr_auto] items-end gap-2">
                            <Input
                              label={index === 0 ? "Locale" : undefined}
                              aria-label={`Variant language ${index + 1}`}
                              placeholder="bn"
                              value={variant.lang}
                              onChange={(e) => updateVariant(index, { lang: e.target.value })}
                            />
                            <Input
                              label={index === 0 ? "Localized title" : undefined}
                              aria-label={`Variant title ${index + 1}`}
                              placeholder="Bengali title"
                              value={variant.title ?? ""}
                              onChange={(e) => updateVariant(index, { title: e.target.value })}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove variant ${index + 1}`}
                              onClick={() => removeVariant(index)}
                            >
                              <Trash2 className="h-4 w-4 text-text-muted" aria-hidden="true" />
                            </Button>
                          </div>
                          <Textarea
                            aria-label={`Variant description ${index + 1}`}
                            rows={2}
                            placeholder="Operator-reviewed localized description"
                            value={variant.description ?? ""}
                            onChange={(e) => updateVariant(index, { description: e.target.value })}
                          />
                          <Input
                            aria-label={`Variant URL ${index + 1}`}
                            type="url"
                            placeholder="https://www.example.com/bn/"
                            value={variant.url ?? ""}
                            onChange={(e) => updateVariant(index, { url: e.target.value })}
                          />
                          {check && (
                            <p className="nums text-caption text-text-muted">
                              {check.titlePixel}px title · {check.descPixel}px description
                              {check.mixedTitle ? " · mixed title" : ""}
                              {!check.validTag ? " · invalid tag" : ""}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={addVariant}
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Add language variant
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </PanelCard>
        </div>

        {/* Right: SERP Preview, Checks, Output */}
        <div className="space-y-5">
          <PanelCard
            title="Desktop Google SERP Preview"
            subtitle="Truncates automatically at 580px (title) and 920px (description) with …"
          >
            <Spotlight className="rounded-md border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-caption text-text-muted">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface-2 text-overline text-text">
                  G
                </span>
                <span className="truncate">{analysis.serpPreview.displayUrl}</span>
                {analysis.serpPreview.title.truncated || analysis.serpPreview.description.truncated ? (
                  <Badge variant="warning" className="ml-auto">
                    Truncated
                  </Badge>
                ) : (
                  <Badge variant="success" className="ml-auto">
                    Fits budget
                  </Badge>
                )}
              </div>
              <motion.p
                layout="position"
                transition={MOTION_SPRINGS.interactive}
                className="mt-2 text-heading font-medium leading-snug text-link"
              >
                {analysis.serpPreview.title.text.endsWith("…") ? (
                  <>
                    <span>{analysis.serpPreview.title.text.slice(0, -1)}</span>
                    <span className="ml-0.5 rounded-sm bg-error-soft px-1 text-error-fg">…</span>
                  </>
                ) : (
                  analysis.serpPreview.title.text
                )}
              </motion.p>
              <motion.p
                layout="position"
                transition={MOTION_SPRINGS.interactive}
                className="mt-1.5 text-body leading-relaxed text-text-muted"
              >
                {analysis.serpPreview.description.text.endsWith("…") ? (
                  <>
                    <span>{analysis.serpPreview.description.text.slice(0, -1)}</span>
                    <span className="ml-0.5 rounded-sm bg-warning-soft px-1 text-warning-fg">…</span>
                  </>
                ) : (
                  analysis.serpPreview.description.text
                )}
              </motion.p>
            </Spotlight>
          </PanelCard>

          <PanelCard title="Deterministic SEO Checks">
            <ul className="space-y-2.5">
              {analysis.checks.map((check) => {
                const iconKind =
                  check.status === "pass"
                    ? "success"
                    : check.status === "warn"
                      ? "warning"
                      : "error";
                return (
                  <li
                    key={check.id}
                    className="flex items-start gap-2.5 rounded-sm border border-border bg-surface-2/50 px-3 py-2"
                  >
                    <div className="pt-0.5">
                      <StatusIcon status={iconKind} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-caption font-semibold text-text">{check.label}</span>
                        <Badge variant={iconKind}>{check.status}</Badge>
                      </div>
                      <p className="mt-0.5 text-caption text-text-muted">{check.message}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </PanelCard>

          <PanelCard
            title="Generated <head> HTML"
            subtitle="All user values escaped for HTML text and attribute safety."
            actions={
              <ToolOutputActions
                content={analysis.headHtml}
                filename="meta-tags.html"
                mimeType="text/html;charset=utf-8"
              />
            }
          >
            <pre className="max-h-80 overflow-auto rounded-sm border border-border bg-surface-2 p-3 font-mono text-caption text-text">
              <code>{analysis.headHtml}</code>
            </pre>
          </PanelCard>
        </div>
      </div>
    </div>
  );
}
