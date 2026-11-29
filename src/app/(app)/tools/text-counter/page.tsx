import type { Metadata } from "next";
import { TextCounterTool } from "@/components/tools/TextCounterTool";

export const metadata: Metadata = {
  title: "Free Text & Keyword Density Counter — SEO & GEO Studio",
  description:
    "Analyze word counts, reading time, sentence length, 1-3 gram keyword density, and Bengali/Unicode text client-side with zero AI cost or server limits.",
};

export default function TextCounterToolPage() {
  return <TextCounterTool />;
}
