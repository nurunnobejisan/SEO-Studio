import { notFound } from "next/navigation";
import { WorkspaceFeatureClient, type WorkspaceModule } from "@/components/open-seo/WorkspaceFeatureClient";

const modules: Record<string, WorkspaceModule> = { keywords: "keyword-research", "domain-overview": "domain-overview", backlinks: "backlinks" };

export default function ResearchFeaturePage({ params }: { params: { feature: string } }) {
  const featureModule = modules[params.feature];
  if (!featureModule) notFound();
  return <WorkspaceFeatureClient module={featureModule} />;
}
