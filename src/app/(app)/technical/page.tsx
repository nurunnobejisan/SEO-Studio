import type { Metadata } from "next";
import { TechnicalWorkbenchClient } from "@/components/hospitality/TechnicalWorkbenchClient";

export const metadata: Metadata = {
  title: "Technical SEO Workbench (/technical) — SEO & GEO Studio",
};

export default function TechnicalWorkbenchRoute() {
  return <TechnicalWorkbenchClient />;
}
