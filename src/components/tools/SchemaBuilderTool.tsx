"use client";

import * as React from "react";
import { ExternalLink, Plus, RotateCcw, Trash2 } from "lucide-react";
import { InlineAlert, PageHeader, PanelCard } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
  Button,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@/components/ui/index";
import {
  buildBreadcrumbListJsonLd,
  buildFaqPageJsonLd,
  buildHotelJsonLd,
  createHotelFormDefaults,
  RICH_RESULTS_TEST_URL,
  type BreadcrumbFormInput,
  type FaqPageFormInput,
  type HotelFormInput,
  type SchemaTemplateType,
} from "@/core/tools/schema-builder";
import { ToolOutputActions } from "./ToolActions";

export function SchemaBuilderTool() {
  const { activeProperty } = useWorkspace();
  const [templateType, setTemplateType] = React.useState<SchemaTemplateType>("Hotel");

  const [hotelForm, setHotelForm] = React.useState<HotelFormInput>(() => createHotelFormDefaults());
  const [hotelTouched, setHotelTouched] = React.useState(false);

  const [faqForm, setFaqForm] = React.useState<FaqPageFormInput>({
    url: "",
    items: [{ question: "", answer: "" }],
  });

  const [breadcrumbForm, setBreadcrumbForm] = React.useState<BreadcrumbFormInput>({
    items: [
      { name: "Home", url: "" },
      { name: "Accommodations", url: "" },
    ],
  });

  const applyPropertyToHotel = React.useCallback(
    (force: boolean = false) => {
      if (!activeProperty.name && !activeProperty.url) return;
      if (hotelTouched && !force) return;
      const defaults = createHotelFormDefaults(activeProperty);
      setHotelForm((prev) => ({
        ...prev,
        name: force || !prev.name ? defaults.name : prev.name,
        url: force || !prev.url ? defaults.url : prev.url,
        address: {
          ...prev.address,
          addressLocality:
            force || !prev.address.addressLocality
              ? defaults.address.addressLocality
              : prev.address.addressLocality,
          addressRegion:
            force || !prev.address.addressRegion
              ? defaults.address.addressRegion
              : prev.address.addressRegion,
        },
      }));
    },
    [activeProperty, hotelTouched]
  );

  React.useEffect(() => {
    applyPropertyToHotel(false);
  }, [applyPropertyToHotel]);

  const buildResult = React.useMemo(() => {
    if (templateType === "Hotel") return buildHotelJsonLd(hotelForm);
    if (templateType === "FAQPage") return buildFaqPageJsonLd(faqForm);
    return buildBreadcrumbListJsonLd(breadcrumbForm);
  }, [templateType, hotelForm, faqForm, breadcrumbForm]);

  const updateHotel = <K extends keyof HotelFormInput>(key: K, value: HotelFormInput[K]) => {
    setHotelTouched(true);
    setHotelForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateListEntry = (
    key: "image" | "amenityFeature" | "sameAs",
    index: number,
    value: string
  ) => {
    setHotelTouched(true);
    setHotelForm((prev) => ({
      ...prev,
      [key]: prev[key].map((item, i) => (i === index ? value : item)),
    }));
  };

  const addListEntry = (key: "image" | "amenityFeature" | "sameAs") => {
    setHotelTouched(true);
    setHotelForm((prev) => ({ ...prev, [key]: [...prev[key], ""] }));
  };

  const removeListEntry = (key: "image" | "amenityFeature" | "sameAs", index: number) => {
    setHotelTouched(true);
    setHotelForm((prev) => ({
      ...prev,
      [key]: prev[key].filter((_, i) => i !== index),
    }));
  };

  type HotelVariant = HotelFormInput["languageVariants"][number];

  const addHotelVariant = () => {
    setHotelTouched(true);
    setHotelForm((prev) => ({
      ...prev,
      languageVariants: [...prev.languageVariants, { lang: "bn", name: "", description: "" }],
    }));
  };

  const updateHotelVariant = (index: number, patch: Partial<HotelVariant>) => {
    setHotelTouched(true);
    setHotelForm((prev) => ({
      ...prev,
      languageVariants: prev.languageVariants.map((variant, i) =>
        i === index ? { ...variant, ...patch } : variant
      ),
    }));
  };

  const removeHotelVariant = (index: number) => {
    setHotelTouched(true);
    setHotelForm((prev) => ({
      ...prev,
      languageVariants: prev.languageVariants.filter((_, i) => i !== index),
    }));
  };

  const hasProperty = Boolean(activeProperty.name.trim() || activeProperty.url.trim());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Schema (JSON-LD) Builder"
        description="Build Zod-validated Hotel, FAQPage, and BreadcrumbList JSON-LD with strict grounding."
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Free Tools" },
          { label: "Schema (JSON-LD) Builder" },
        ]}
        meta={<Badge variant="brand">Deterministic · Zod Validated</Badge>}
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            {hasProperty && templateType === "Hotel" && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setHotelTouched(false);
                  applyPropertyToHotel(true);
                }}
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Prefill {activeProperty.name || "property"}
              </Button>
            )}
            <Button variant="secondary" size="sm" asChild>
              <a
                href={RICH_RESULTS_TEST_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5"
              >
                Validate in Rich Results Test
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Button>
          </div>
        }
      />

      <InlineAlert
        variant="notice"
        title="Strictly Grounded Property Claims"
        description="Only identity fields (name, URL, city, state) prefill from your active property. Amenities, star ratings, prices, phone numbers, and check-in times stay blank unless you enter verified facts."
      />

      <Tabs
        value={templateType}
        onValueChange={(v) => setTemplateType(v as SchemaTemplateType)}
      >
        <TabsList>
          <TabsTrigger value="Hotel">Hotel</TabsTrigger>
          <TabsTrigger value="FAQPage">FAQPage</TabsTrigger>
          <TabsTrigger value="BreadcrumbList">BreadcrumbList</TabsTrigger>
        </TabsList>

        <div className="mt-5 grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Form */}
          <div className="xl:col-span-6">
            <TabsContent value="Hotel" className="mt-0">
              <PanelCard title="Hotel Schema Fields">
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      label="Hotel Name *"
                      placeholder="The Nines, a Luxury Collection Hotel"
                      value={hotelForm.name}
                      onChange={(e) => updateHotel("name", e.target.value)}
                      error={buildResult.errors["name"]}
                    />
                    <Input
                      label="Canonical URL *"
                      type="url"
                      placeholder="https://www.thenines.com/"
                      value={hotelForm.url}
                      onChange={(e) => updateHotel("url", e.target.value)}
                      error={buildResult.errors["url"]}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      label="Telephone (E.164-ish)"
                      placeholder="+1-503-555-0199"
                      value={hotelForm.telephone}
                      onChange={(e) => updateHotel("telephone", e.target.value)}
                      error={buildResult.errors["telephone"]}
                    />
                    <Input
                      label="Price Range"
                      placeholder="$$$"
                      value={hotelForm.priceRange}
                      onChange={(e) => updateHotel("priceRange", e.target.value)}
                    />
                    <Input
                      label="Star Rating (1–5)"
                      type="number"
                      min={1}
                      max={5}
                      step={0.5}
                      placeholder="Leave blank unless verified"
                      value={hotelForm.starRating}
                      onChange={(e) => updateHotel("starRating", e.target.value)}
                      error={buildResult.errors["starRating"]}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      label="Check-in Time (ISO HH:MM)"
                      placeholder="15:00"
                      value={hotelForm.checkinTime}
                      onChange={(e) => updateHotel("checkinTime", e.target.value)}
                      error={buildResult.errors["checkinTime"]}
                    />
                    <Input
                      label="Check-out Time (ISO HH:MM)"
                      placeholder="11:00"
                      value={hotelForm.checkoutTime}
                      onChange={(e) => updateHotel("checkoutTime", e.target.value)}
                      error={buildResult.errors["checkoutTime"]}
                    />
                  </div>

                  <div className="space-y-3 border-t border-border pt-3">
                    <p className="text-caption font-medium text-text-muted">PostalAddress</p>
                    <Input
                      label="Street Address"
                      placeholder="525 SW Morrison St"
                      value={hotelForm.address.streetAddress}
                      onChange={(e) =>
                        updateHotel("address", { ...hotelForm.address, streetAddress: e.target.value })
                      }
                    />
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Input
                        label="City"
                        placeholder="Portland"
                        value={hotelForm.address.addressLocality}
                        onChange={(e) =>
                          updateHotel("address", {
                            ...hotelForm.address,
                            addressLocality: e.target.value,
                          })
                        }
                      />
                      <Input
                        label="State / Region"
                        placeholder="OR"
                        value={hotelForm.address.addressRegion}
                        onChange={(e) =>
                          updateHotel("address", {
                            ...hotelForm.address,
                            addressRegion: e.target.value,
                          })
                        }
                      />
                      <Input
                        label="Postal Code"
                        placeholder="97204"
                        value={hotelForm.address.postalCode}
                        onChange={(e) =>
                          updateHotel("address", {
                            ...hotelForm.address,
                            postalCode: e.target.value,
                          })
                        }
                      />
                      <Input
                        label="Country"
                        placeholder="US"
                        value={hotelForm.address.addressCountry}
                        onChange={(e) =>
                          updateHotel("address", {
                            ...hotelForm.address,
                            addressCountry: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
                    <Input
                      label="Geo Latitude"
                      placeholder="45.5189"
                      value={hotelForm.geo.latitude}
                      onChange={(e) =>
                        updateHotel("geo", { ...hotelForm.geo, latitude: e.target.value })
                      }
                      error={buildResult.errors["geo.latitude"] || buildResult.errors["geo"]}
                    />
                    <Input
                      label="Geo Longitude"
                      placeholder="-122.6780"
                      value={hotelForm.geo.longitude}
                      onChange={(e) =>
                        updateHotel("geo", { ...hotelForm.geo, longitude: e.target.value })
                      }
                      error={buildResult.errors["geo.longitude"]}
                    />
                  </div>

                  {/* Dynamic arrays: image[], amenityFeature[], sameAs[] */}
                  {(
                    [
                      { key: "image", label: "Image URLs", placeholder: "https://www.example.com/photo.jpg" },
                      { key: "amenityFeature", label: "Verified Amenities", placeholder: "Fitness Center" },
                      { key: "sameAs", label: "sameAs Profile URLs", placeholder: "https://www.instagram.com/hotel/" },
                    ] as const
                  ).map(({ key, label, placeholder }) => (
                    <div key={key} className="space-y-2 border-t border-border pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-caption font-medium text-text-muted">{label}</span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => addListEntry(key)}
                          icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          Add
                        </Button>
                      </div>
                      {hotelForm[key].map((val, idx) => (
                        <div key={idx} className="flex items-start gap-2">
                          <Input
                            aria-label={`${label} ${idx + 1}`}
                            placeholder={placeholder}
                            value={val}
                            onChange={(e) => updateListEntry(key, idx, e.target.value)}
                            error={buildResult.errors[`${key}.${idx}`]}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${label} ${idx + 1}`}
                            onClick={() => removeListEntry(key, idx)}
                          >
                            <Trash2 className="h-4 w-4 text-text-muted" aria-hidden="true" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="space-y-2 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-caption font-medium text-text-muted">
                      Localized Hotel cluster (opt-in)
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={addHotelVariant}
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Add language
                    </Button>
                  </div>
                  <p className="text-caption text-text-muted">
                    Operator-supplied names/descriptions become language-tagged JSON-LD values
                    with matching `inLanguage`. Mixed-script names are rejected.
                  </p>
                  {hotelForm.languageVariants.map((variant, index) => (
                    <div
                      key={index}
                      className="space-y-2 rounded-sm border border-border bg-surface-2/50 p-3"
                    >
                      <div className="grid grid-cols-[120px_1fr_auto] items-end gap-2">
                        <Input
                          aria-label={`Schema variant language ${index + 1}`}
                          placeholder="bn"
                          value={variant.lang}
                          onChange={(e) => updateHotelVariant(index, { lang: e.target.value })}
                          error={buildResult.errors[`languageVariants.${index}.lang`]}
                        />
                        <Input
                          aria-label={`Schema variant name ${index + 1}`}
                          placeholder="Localized hotel name"
                          value={variant.name}
                          onChange={(e) => updateHotelVariant(index, { name: e.target.value })}
                          error={buildResult.errors[`languageVariants.${index}.name`]}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove schema variant ${index + 1}`}
                          onClick={() => removeHotelVariant(index)}
                        >
                          <Trash2 className="h-4 w-4 text-text-muted" aria-hidden="true" />
                        </Button>
                      </div>
                      <Textarea
                        aria-label={`Schema variant description ${index + 1}`}
                        rows={2}
                        placeholder="Operator-reviewed localized description"
                        value={variant.description}
                        onChange={(e) =>
                          updateHotelVariant(index, { description: e.target.value })
                        }
                      />
                    </div>
                  ))}
                </div>
              </PanelCard>
            </TabsContent>

            <TabsContent value="FAQPage" className="mt-0">
              <PanelCard
                title="FAQPage Questions & Answers"
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setFaqForm((prev) => ({
                        ...prev,
                        items: [...prev.items, { question: "", answer: "" }],
                      }))
                    }
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Add Q&amp;A
                  </Button>
                }
              >
                <div className="space-y-4">
                  <Input
                    label="Page URL (optional)"
                    type="url"
                    placeholder="https://www.example.com/faq/"
                    value={faqForm.url}
                    onChange={(e) => setFaqForm((prev) => ({ ...prev, url: e.target.value }))}
                    error={buildResult.errors["url"]}
                  />

                  {faqForm.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="space-y-3 rounded-sm border border-border bg-surface-2/40 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-caption font-medium text-text">
                          Question #{idx + 1}
                        </span>
                        {faqForm.items.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setFaqForm((prev) => ({
                                ...prev,
                                items: prev.items.filter((_, i) => i !== idx),
                              }))
                            }
                            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                      <Input
                        label="Question *"
                        placeholder="What time is check-in and check-out?"
                        value={item.question}
                        onChange={(e) =>
                          setFaqForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) =>
                              i === idx ? { ...row, question: e.target.value } : row
                            ),
                          }))
                        }
                        error={buildResult.errors[`items.${idx}.question`]}
                      />
                      <Textarea
                        label="Accepted Answer *"
                        rows={2}
                        placeholder="Standard check-in begins at 3:00 PM and check-out is at 11:00 AM."
                        value={item.answer}
                        onChange={(e) =>
                          setFaqForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) =>
                              i === idx ? { ...row, answer: e.target.value } : row
                            ),
                          }))
                        }
                        error={buildResult.errors[`items.${idx}.answer`]}
                      />
                    </div>
                  ))}
                </div>
              </PanelCard>
            </TabsContent>

            <TabsContent value="BreadcrumbList" className="mt-0">
              <PanelCard
                title="BreadcrumbList Trail"
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setBreadcrumbForm((prev) => ({
                        ...prev,
                        items: [...prev.items, { name: "", url: "" }],
                      }))
                    }
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Add crumb
                  </Button>
                }
              >
                <div className="space-y-3">
                  {breadcrumbForm.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 items-start gap-2 rounded-sm border border-border bg-surface-2/40 p-3 sm:grid-cols-[1fr_1.4fr_auto]"
                    >
                      <Input
                        label={`Position ${idx + 1} Label *`}
                        placeholder="Home"
                        value={item.name}
                        onChange={(e) =>
                          setBreadcrumbForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) =>
                              i === idx ? { ...row, name: e.target.value } : row
                            ),
                          }))
                        }
                        error={buildResult.errors[`items.${idx}.name`]}
                      />
                      <Input
                        label="URL *"
                        type="url"
                        placeholder="https://www.example.com/rooms/"
                        value={item.url}
                        onChange={(e) =>
                          setBreadcrumbForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) =>
                              i === idx ? { ...row, url: e.target.value } : row
                            ),
                          }))
                        }
                        error={buildResult.errors[`items.${idx}.url`]}
                      />
                      {breadcrumbForm.items.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="mt-6"
                          aria-label={`Remove breadcrumb ${idx + 1}`}
                          onClick={() =>
                            setBreadcrumbForm((prev) => ({
                              ...prev,
                              items: prev.items.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4 text-text-muted" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </PanelCard>
            </TabsContent>
          </div>

          {/* Right: Output */}
          <div className="space-y-5 xl:col-span-6">
            <PanelCard
              title="JSON-LD Output"
              subtitle={
                buildResult.ok
                  ? "Valid schema ready for Rich Results Test."
                  : "Resolve highlighted validation errors to generate JSON-LD."
              }
              actions={
                buildResult.ok ? (
                  <ToolOutputActions
                    content={buildResult.scriptTag}
                    filename={`${templateType.toLowerCase()}-schema.html`}
                    mimeType="text/html;charset=utf-8"
                    copyLabel="Copy <script>"
                    downloadLabel="Download"
                  />
                ) : undefined
              }
            >
              {!buildResult.ok ? (
                <InlineAlert
                  variant="warning"
                  title="Complete required schema fields"
                  description={Object.values(buildResult.errors).slice(0, 3).join(" · ")}
                />
              ) : (
                <Tabs defaultValue="script">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TabsList>
                      <TabsTrigger value="script">&lt;script&gt; Tag</TabsTrigger>
                      <TabsTrigger value="json">Pretty JSON</TabsTrigger>
                    </TabsList>
                    <ToolOutputActions
                      content={buildResult.prettyJson}
                      filename={`${templateType.toLowerCase()}-schema.json`}
                      mimeType="application/ld+json"
                      copyLabel="Copy JSON"
                      downloadLabel="Download JSON"
                    />
                  </div>
                  <TabsContent value="script">
                    <pre className="max-h-[32rem] overflow-auto rounded-sm border border-border bg-surface-2 p-3 font-mono text-caption text-text">
                      <code>{buildResult.scriptTag}</code>
                    </pre>
                  </TabsContent>
                  <TabsContent value="json">
                    <pre className="max-h-[32rem] overflow-auto rounded-sm border border-border bg-surface-2 p-3 font-mono text-caption text-text">
                      <code>{buildResult.prettyJson}</code>
                    </pre>
                  </TabsContent>
                </Tabs>
              )}
            </PanelCard>
          </div>
        </div>
      </Tabs>
    </div>
  );
}
