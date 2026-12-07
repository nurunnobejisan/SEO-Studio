import type { Metadata } from "next";
import { SchemaBuilderTool } from "@/components/tools/SchemaBuilderTool";
import { SchemaDeliverableTool } from "@/components/tools/SchemaDeliverableTool";

export const metadata: Metadata = {
  title: "Free JSON-LD Schema Builder for Hotels — SEO & GEO Studio",
  description:
    "Build and validate Hotel, FAQPage, and BreadcrumbList JSON-LD structured data with Zod checks, active property prefill, and Rich Results Test export.",
};

export default function SchemaBuilderToolPage() {
  return (
    <div className="space-y-6">
      <SchemaDeliverableTool />
      <SchemaBuilderTool />
    </div>
  );
}
