import type { Metadata } from "next";
import { IngestDropzoneClient } from "@/components/hospitality/IngestDropzoneClient";

export const metadata: Metadata = {
  title: "Universal Data Dropzone (/ingest) — SEO & GEO Studio",
};

export default function IngestPage() {
  return <IngestDropzoneClient />;
}
