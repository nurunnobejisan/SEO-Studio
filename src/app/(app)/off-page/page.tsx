import type { Metadata } from "next";
import { OffPageWorkbenchClient } from "@/components/hospitality/OffPageWorkbenchClient";

export const metadata: Metadata = {
  title: "Off-Page SEO & PR Workbench (/off-page) — SEO & GEO Studio",
};

export default function OffPageWorkbenchRoute() {
  return <OffPageWorkbenchClient />;
}
