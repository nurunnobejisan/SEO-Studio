import type { Metadata } from "next";
import { DuplicateContentClient } from "@/components/pages/DuplicateContentClient";

export const metadata: Metadata = {
  title: "Duplicate Content Audit — SEO & GEO Studio",
};

export default function AuditDuplicateContentPage() {
  return <DuplicateContentClient />;
}
