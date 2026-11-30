import * as React from "react";
import { Badge } from "@/components/ui/index";
import { cn } from "@/lib/utils";

export type ProvenanceStatus = "measured" | "estimated" | "imported" | "unavailable";

const STATUS_META: Record<
  ProvenanceStatus,
  { label: string; variant: "success" | "notice" | "brand" | "neutral"; title: string }
> = {
  measured: {
    label: "Measured",
    variant: "success",
    title: "Measured from crawl or audit data.",
  },
  estimated: {
    label: "Estimated",
    variant: "notice",
    title: "Estimated by a documented heuristic, not a direct measurement.",
  },
  imported: {
    label: "Imported",
    variant: "brand",
    title: "Imported from user-provided data.",
  },
  unavailable: {
    label: "Unavailable",
    variant: "neutral",
    title: "Not available. Connect a source or import data to measure this.",
  },
};

export interface ProvenanceBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: ProvenanceStatus;
  label?: string;
}

export function ProvenanceBadge({ status, label, className, ...props }: ProvenanceBadgeProps) {
  const meta = STATUS_META[status];
  return (
    <Badge
      variant={meta.variant}
      className={cn("align-middle", className)}
      title={meta.title}
      aria-label={`${label ?? "Data"}: ${meta.label}`}
      {...props}
    >
      {meta.label}
    </Badge>
  );
}
