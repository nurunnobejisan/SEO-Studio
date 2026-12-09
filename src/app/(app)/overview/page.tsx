import type { Metadata } from "next";
import { DashboardPageClient } from "@/components/pages/DashboardPageClient";

export const metadata: Metadata = {
  title: "SEO & GEO Studio — Audit Dashboard",
  description: "The original SEO-Studio dashboard for site audits, task progress, and recent runs.",
};

export default function SeoStudioOverviewPage() {
  return <DashboardPageClient />;
}
