"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, FileBarChart2, FileDown, FileText, Mail, Presentation } from "lucide-react";
import { DataTable, EmptyState, InlineAlert, PageHeader } from "@/components/data/index";
import { Spotlight, Stagger, StaggerItem } from "@/components/motion";
import { ClientReportBuilder } from "@/components/reports/ClientReportBuilder";
import { HospitalityReportCenter } from "@/components/hospitality/HospitalityReportCenter";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/index";
import { TASKS_CONFIG } from "@/tasks/tasks.config";

const DELIVERABLE_TYPES = [
  {
    type: "deck",
    title: "Executive Pitch Deck (PDF)",
    description: "White-label 2-page GM and asset manager summary ready to print or save as PDF.",
    icon: FileText,
  },
  {
    type: "pptx",
    title: "SEO Visibility Deck (PPTX)",
    description: "Downloadable PowerPoint deck generated from measured audit data.",
    icon: Presentation,
  },
  {
    type: "preview",
    title: "Slide Deck Preview",
    description: "Interactive slide-by-slide preview before client export.",
    icon: FileBarChart2,
  },
  {
    type: "report-export",
    title: "Audit Report Export (PPTX)",
    description: "Download a local PPTX report from your latest measured audit.",
    icon: FileDown,
  },
  {
    type: "memo",
    title: "Executive Memo",
    description: "Concise strategy memo summarizing priority SEO & GEO actions.",
    icon: FileText,
  },
  {
    type: "email",
    title: "Client Email Dispatcher",
    description: "Formatted client update email with report context and next steps.",
    icon: Mail,
  },
];

export function ReportsGalleryClient() {
  const { activeProperty, latestRuns, runsLoaded, auditReport, auditLoading, auditError, runFullWebsiteAudit } = useWorkspace();

  const historyRows = React.useMemo(() => {
    return Object.values(latestRuns)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => {
        const cfg = TASKS_CONFIG.find((t) => t.id === r.taskId);
        return {
          taskId: r.taskId,
          taskName: cfg?.name ?? r.taskId,
          date: new Date(r.createdAt).toLocaleString(),
          status: r.status,
          outputUrl: r.outputUrl,
        };
      });
  }, [latestRuns]);

  const hasAudit = Boolean(auditReport);
  const generateDisabledReason = "Run a website audit before generating deliverables.";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reports & Deliverables"
        description="Generate client-ready deliverables from measured audit data."
        secondaryActions={[{ label: "Run History", href: "/reports/history" }]}
        primaryAction={
          !hasAudit ? (
            <Button variant="primary" onClick={() => void runFullWebsiteAudit()} loading={auditLoading}>
              Run audit
            </Button>
          ) : undefined
        }
      />

      <HospitalityReportCenter />

      {auditError && (
        <InlineAlert
          variant="error"
          title="Audit unavailable"
          description={`Could not load audit data. ${auditError}`}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}

      {!hasAudit && !auditLoading && (
        <InlineAlert
          variant="warning"
          title="Audit required"
          description="Generate is disabled until a website audit exists in this workspace. Run an audit to create measured report inputs."
        />
      )}

      <Stagger className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" >
        {DELIVERABLE_TYPES.map((item, idx) => {
          const Icon = item.icon;
          return (
            <StaggerItem key={item.type} index={idx}>
              <Card className="flex h-full flex-col justify-between overflow-hidden">
                <Spotlight className="flex h-full flex-col justify-between">
                  <CardHeader className="border-b-0 pb-0">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-surface-2 text-text-muted">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <CardTitle>{item.title}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-2">
                    <CardDescription className="max-w-[72ch]">{item.description}</CardDescription>
                    <div>
                      {hasAudit ? (
                        <Button variant="secondary" size="sm" asChild>
                          <Link href={`/reports/${item.type}`}>Generate</Link>
                        </Button>
                      ) : (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-flex">
                                <Button variant="secondary" size="sm" disabled aria-disabled="true">
                                  Generate
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{generateDisabledReason}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                  </CardContent>
                </Spotlight>
              </Card>
            </StaggerItem>
          );
        })}
      </Stagger>

      <ClientReportBuilder
        propertyName={activeProperty.name}
        propertyDomain={activeProperty.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        auditReport={auditReport}
        hasAudit={hasAudit}
      />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-heading text-text">Recent Deliverable Runs</h2>
          <Link href="/reports/history" className="text-caption font-medium text-link hover:underline">
            View all runs &rarr;
          </Link>
        </div>
        {!runsLoaded ? (
          <div className="space-y-2" aria-live="polite" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : historyRows.length === 0 ? (
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
            title="No report runs yet"
            description="Generate a deliverable after running an audit to populate this history."
            action={
              hasAudit ? (
                <Button variant="secondary" size="sm" asChild>
                  <Link href="/reports/pptx">Generate PPTX report</Link>
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => void runFullWebsiteAudit()} loading={auditLoading}>
                  Run audit
                </Button>
              )
            }
          />
        ) : (
          <DataTable
            data={historyRows}
            emptyTitle="No report runs yet"
            emptyDescription="Generate a deliverable after running an audit to populate this history."
            columns={[
              { accessorKey: "taskName", header: "Task" },
              {
                accessorKey: "date",
                header: "Date",
                cell: ({ row }) => <span className="nums text-text-muted">{row.original.date}</span>,
              },
              {
                accessorKey: "status",
                header: "Status",
                cell: ({ row }) => (
                  <Badge variant={row.original.status === "Done" ? "success" : "neutral"} dot>
                    {row.original.status}
                  </Badge>
                ),
              },
              {
                accessorKey: "outputUrl",
                header: "Output",
                cell: ({ row }) =>
                  row.original.outputUrl ? (
                    <a
                      href={row.original.outputUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-link hover:underline"
                    >
                      Open output
                    </a>
                  ) : (
                    <span className="text-text-subtle">—</span>
                  ),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}
