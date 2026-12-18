"use client";

import * as React from "react";
import { Download, Plus } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { QaGatePanel } from "@/components/hospitality/QaGatePanel";
import { triggerBinaryDownload } from "@/core/hospitality/exporters";
import { prepareCitationNapDeliverable } from "@/core/hospitality/onpage-local-engine";
import { useHospitalityStore } from "@/core/hospitality/store";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui/index";

export function LocalWorkbenchClient() {
  const {
    activeProperty,
    datasets,
    updateActiveProperty,
    updateDatasets,
    recordDeliverableExport,
  } = useHospitalityStore();

  const [exporting, setExporting] = React.useState(false);
  const [dirName, setDirName] = React.useState("");
  const [listedName, setListedName] = React.useState("");
  const [listedAddr, setListedAddr] = React.useState("");
  const [listedPhone, setListedPhone] = React.useState("");

  const deliverable = React.useMemo(
    () => prepareCitationNapDeliverable(activeProperty, datasets),
    [activeProperty, datasets]
  );

  const handleAddCitation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirName.trim()) return;
    updateDatasets((prev) => ({
      ...prev,
      citations: [
        ...prev.citations,
        {
          directory: dirName.trim(),
          listedName: listedName.trim() || activeProperty.nap.name,
          listedAddress: listedAddr.trim() || activeProperty.nap.address,
          listedPhone: listedPhone.trim() || activeProperty.nap.phone,
          listedWebsite: activeProperty.nap.website,
          listingUrl: "",
          sourceFile: "Manual Entry",
        },
      ],
    }));
    setDirName("");
    setListedName("");
    setListedAddr("");
    setListedPhone("");
  };

  const handleExport = async () => {
    if (deliverable.qa.blocked) return;
    setExporting(true);
    try {
      const bytes = await deliverable.buildBinary();
      triggerBinaryDownload(
        deliverable.filename,
        bytes,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      recordDeliverableExport(23, deliverable.deliverableId, deliverable.filename, deliverable.qa.status);
    } finally {
      setExporting(false);
    }
  };

  const sheet = deliverable.sheets?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Local SEO & Google Map Citation Auditor (/local — Task #23)"
        description="Verify exact-string NAP (Name, Address, Phone, Website) consistency across Google Business Profile, Apple Maps, TripAdvisor, and hospitality directories."
        primaryAction={
          <Button
            variant="primary"
            size="sm"
            loading={exporting}
            disabled={deliverable.qa.blocked}
            icon={<Download className="h-4 w-4" />}
            onClick={() => void handleExport()}
          >
            Export XLSX ({deliverable.filename})
          </Button>
        }
      />

      <PropertyRoutingBar />

      <Card className="shadow-specular">
        <CardHeader>
          <CardTitle>Canonical Property NAP Source of Truth</CardTitle>
          <CardDescription>
            Every citation row is compared character-for-character against these canonical fields.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            aria-label="Canonical Business Name"
            placeholder="Canonical Name"
            value={activeProperty.nap.name}
            onChange={(e) =>
              updateActiveProperty({ nap: { ...activeProperty.nap, name: e.target.value } })
            }
          />
          <Input
            aria-label="Canonical Street Address"
            placeholder="Canonical Street Address"
            value={activeProperty.nap.address}
            onChange={(e) =>
              updateActiveProperty({ nap: { ...activeProperty.nap, address: e.target.value } })
            }
          />
          <Input
            aria-label="Canonical Phone"
            placeholder="Canonical Phone"
            value={activeProperty.nap.phone}
            onChange={(e) =>
              updateActiveProperty({ nap: { ...activeProperty.nap, phone: e.target.value } })
            }
          />
          <Input
            aria-label="Canonical Website"
            placeholder="Canonical Website"
            value={activeProperty.nap.website}
            onChange={(e) =>
              updateActiveProperty({ nap: { ...activeProperty.nap, website: e.target.value } })
            }
          />
        </CardContent>
      </Card>

      <Card className="shadow-specular">
        <CardHeader>
          <CardTitle>Citation Directory Audit Matrix</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleAddCitation} className="grid gap-2.5 sm:grid-cols-5">
            <Input
              placeholder="Directory (e.g. Yelp)"
              value={dirName}
              onChange={(e) => setDirName(e.target.value)}
              required
            />
            <Input
              placeholder="Listed Name"
              value={listedName}
              onChange={(e) => setListedName(e.target.value)}
            />
            <Input
              placeholder="Listed Address"
              value={listedAddr}
              onChange={(e) => setListedAddr(e.target.value)}
            />
            <Input
              placeholder="Listed Phone"
              value={listedPhone}
              onChange={(e) => setListedPhone(e.target.value)}
            />
            <Button type="submit" variant="secondary" size="sm" icon={<Plus className="h-4 w-4" />}>
              Add Listing
            </Button>
          </form>

          {sheet && (
            <div className="overflow-x-auto rounded-sm border border-border">
              <table className="w-full text-left text-table">
                <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                  <tr>
                    {sheet.headers.map((h) => (
                      <th key={h} className="px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sheet.rows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-text">
                          {cell === null ? "—" : String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <QaGatePanel qa={deliverable.qa} />
    </div>
  );
}
