import type { Metadata } from "next";
import { MetaTagGenerator } from "@/components/tools/MetaTagGenerator";

export const metadata: Metadata = {
  title: "Free Meta Tag Generator & SERP Preview — SEO & GEO Studio",
  description:
    "Generate escaped HTML meta tags, Open Graph metadata, and hreflang links with live 580px title and 920px description pixel budgets and desktop SERP preview.",
};

export default function MetaTagsToolPage() {
  return <MetaTagGenerator />;
}
