import type { Metadata } from "next";
import { FixOutcomesClient } from "@/components/pages/FixOutcomesClient";

export const metadata: Metadata = {
  title: "Fix outcomes — SEO & GEO Studio",
};

export default function FixOutcomesPage() {
  return <FixOutcomesClient />;
}
