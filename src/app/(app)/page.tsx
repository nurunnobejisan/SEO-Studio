import type { Metadata } from "next";
import { UnifiedHomeExperience } from "@/components/studio/UnifiedHomeExperience";

export const metadata: Metadata = {
  title: "SEO Studio Workspace: Audits, Keywords & AI Visibility",
  description:
    "Zero-friction single-URL orchestrated SEO & GEO audit pipeline with 580px/920px SERP pixel budgeting, JSON-LD intelligence, and executive PDF reporting.",
};

export default function Home() {
  return <UnifiedHomeExperience />;
}
