import type { Metadata } from "next";
import { SchemaBuilderTool } from "@/components/tools/SchemaBuilderTool";

export const metadata: Metadata = {
  title: "Free JSON-LD Schema Builder for Hotels — SEO & GEO Studio",
  description:
    "Build and validate Hotel, FAQPage, and BreadcrumbList JSON-LD structured data with Zod checks, active property prefill, and Rich Results Test export.",
};

export default function SchemaBuilderToolPage() {
  return <SchemaBuilderTool />;
}
