import type { Metadata } from "next";
import { WorkspaceFeatureClient } from "@/components/open-seo/WorkspaceFeatureClient";

export const metadata: Metadata = {
  title: "SEO Studio Workspace: Audits, Keywords & AI Visibility",
  description:
    "Browser-local SEO tools for audits, keywords, rankings, Search Console, reports, and AI visibility, with BYOK data for six vertical packs, hotel first.",
};

export default function Home() {
  return <WorkspaceFeatureClient module="dashboard" />;
}
