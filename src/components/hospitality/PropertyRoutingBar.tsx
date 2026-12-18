"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Plus, Upload } from "lucide-react";
import { useHospitalityStore } from "@/core/hospitality/store";
import type { ClientBaselineCohort, HospitalityPropertyType } from "@/core/hospitality/types";
import { Badge, Button, Card, CardContent, Input } from "@/components/ui/index";

const SUITE_NAV = [
  { label: "Fleet Command", href: "/dashboard" },
  { label: "Data Ingest", href: "/ingest" },
  { label: "Kickoff (#1)", href: "/kickoff" },
  { label: "On-Page (#3-#11)", href: "/on-page" },
  { label: "Technical (#12-#16)", href: "/technical" },
  { label: "Off-Page (#17-#22)", href: "/off-page" },
  { label: "Local (#23)", href: "/local" },
  { label: "Report Center (/reports)", href: "/reports" },
];

export function PropertyRoutingBar() {
  const pathname = usePathname();
  const {
    properties,
    activeProperty,
    datasets,
    selectProperty,
    createProperty,
    updateActiveProperty,
  } = useHospitalityStore();

  const [addingNew, setAddingNew] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newDomain, setNewDomain] = React.useState("");
  const [newCode, setNewCode] = React.useState("");

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    createProperty({
      name: newName,
      domain: newDomain || "hotel.example.com",
      nameCode: newCode || undefined,
    });
    setNewName("");
    setNewDomain("");
    setNewCode("");
    setAddingNew(false);
  };

  const isSampleLoaded = datasets.ingestLogs.some((l) => l.isSampleFixture);

  return (
    <Card className="shadow-specular">
      <CardContent className="space-y-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-border bg-surface-2 text-text">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Active Hospitality Property"
                  value={activeProperty.id}
                  onChange={(e) => selectProperty(e.target.value)}
                  className="min-h-11 rounded-sm border border-border bg-surface px-3 text-body font-semibold text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.nameCode})
                    </option>
                  ))}
                </select>
                <Badge variant="brand" dot>
                  {activeProperty.propertyType}
                </Badge>
                <Badge variant={activeProperty.baselineCohort === "current" ? "success" : "warning"}>
                  {activeProperty.baselineCohort === "current"
                    ? "Post-Oct 1, 2026 Cohort"
                    : "Pre-Oct 1, 2026 Legacy Cohort"}
                </Badge>
                {isSampleLoaded ? (
                  <Badge variant="notice">QA Sample Fixture Active</Badge>
                ) : (
                  <Badge variant="neutral">
                    {datasets.keywords.length} KWs · {datasets.crawlPages.length} Pages ·{" "}
                    {datasets.aiPrompts.length} AI Prompts
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Property Type Routing"
              value={activeProperty.propertyType}
              onChange={(e) =>
                updateActiveProperty({ propertyType: e.target.value as HospitalityPropertyType })
              }
              className="min-h-11 rounded-sm border border-border bg-surface px-2.5 text-caption font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <option value="Branded">Type: Branded</option>
              <option value="Vanity">Type: Vanity / Soft Brand</option>
              <option value="Independent">Type: Independent (Indy)</option>
            </select>

            <select
              aria-label="Client Baseline Cohort"
              value={activeProperty.baselineCohort}
              onChange={(e) =>
                updateActiveProperty({ baselineCohort: e.target.value as ClientBaselineCohort })
              }
              className="min-h-11 rounded-sm border border-border bg-surface px-2.5 text-caption font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <option value="current">Cohort: Current (Post-Oct 1, 2026)</option>
              <option value="pre_oct_2026">Cohort: Pre-Oct 1, 2026</option>
            </select>

            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setAddingNew((v) => !v)}
            >
              New Property
            </Button>
            <Button variant="secondary" size="sm" asChild>
              <Link href="/ingest">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Ingest Data
              </Link>
            </Button>
          </div>
        </div>

        {addingNew && (
          <form
            onSubmit={handleCreate}
            className="grid gap-2.5 rounded-sm border border-border bg-surface-2 p-3 sm:grid-cols-4"
          >
            <Input
              placeholder="Property Name (e.g. Milan Harbor Hotel)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
            <Input
              placeholder="Domain (e.g. milanharbor.com)"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
            />
            <Input
              placeholder="Namecode (e.g. MILHH)"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Button type="submit" variant="primary" size="sm">
                Create
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setAddingNew(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        <nav
          aria-label="Hospitality 26-Deliverable Workbenches"
          className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3"
        >
          {SUITE_NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-9 items-center rounded-sm px-2.5 py-1 text-caption font-medium transition-colors ${
                  active
                    ? "bg-brand text-brand-fg"
                    : "border border-border bg-surface-2 text-text-muted hover:text-text"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </CardContent>
    </Card>
  );
}
