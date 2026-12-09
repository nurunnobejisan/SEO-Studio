import type { Metadata } from "next";
import { WorkspaceFeatureClient } from "@/components/open-seo/WorkspaceFeatureClient";

export const metadata: Metadata = {
  title: "SEO Studio — Local SEO Workspace",
  description:
    "A browser-local SEO workspace for keywords, rankings, audits, Search Console, AI visibility, and reports.",
};

export default function Home() {
  return <WorkspaceFeatureClient module="dashboard" />;
}
