import type { Metadata } from "next";
import { AgencyCommandCenterClient } from "@/components/hospitality/AgencyCommandCenterClient";

export const metadata: Metadata = {
  title: "Agency Fleet Command Center (/dashboard) — SEO & GEO Studio",
};

export default function AgencyDashboardPage() {
  return <AgencyCommandCenterClient />;
}
