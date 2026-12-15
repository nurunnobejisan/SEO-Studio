import type { Metadata } from "next";
import { UnifiedHomeExperience } from "@/components/studio/UnifiedHomeExperience";

export const metadata: Metadata = {
  title: "SEO Studio Workspace: Audits, Keywords & AI Visibility",
  description:
    "Browser-local tools for audits, keywords, Search Console CSV analysis, reports and AI visibility across six vertical packs, hotel first. Native code only.",
};

export default function Home() {
  return <UnifiedHomeExperience />;
}
