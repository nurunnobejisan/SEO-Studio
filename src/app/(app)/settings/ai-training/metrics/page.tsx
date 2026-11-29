import type { Metadata } from "next";
import { AdapterMetricsClient } from "@/components/pages/AdapterMetricsClient";

export const metadata: Metadata = {
  title: "Adapter Metrics — SEO & GEO Studio",
};

export default function AdapterMetricsPage() {
  return <AdapterMetricsClient />;
}
