import type { Metadata } from "next";
import { QuickAuditTool } from "@/components/tools/QuickAuditTool";

export const metadata: Metadata = {
  title: "Free Basic On-Page HTML SEO Audit Tool — SEO & GEO Studio",
  description:
    "Audit pasted HTML client-side for title and meta pixel budgets, heading hierarchy, image alt text, canonicals, JSON-LD, Open Graph, and link counts.",
};

export default function QuickAuditToolPage() {
  return <QuickAuditTool />;
}
