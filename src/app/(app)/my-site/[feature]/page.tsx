import { notFound } from "next/navigation";
import { WorkspaceFeatureClient, type WorkspaceModule } from "@/components/open-seo/WorkspaceFeatureClient";

const modules: Record<string, WorkspaceModule> = { "gsc-insights": "gsc-insights", "rank-tracking": "rank-tracking", "local-seo": "local-seo", "saved-keywords": "saved-keywords", "site-audit": "site-audit" };

export default function MySiteFeaturePage({ params }: { params: { feature: string } }) {
  const featureModule = modules[params.feature];
  if (!featureModule) notFound();
  return <WorkspaceFeatureClient module={featureModule} />;
}
