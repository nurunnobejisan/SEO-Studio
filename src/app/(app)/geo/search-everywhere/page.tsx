import type { Metadata } from "next";
import { SearchEverywhereClient } from "@/components/pages/SearchEverywhereClient";

export const metadata: Metadata = {
  title: "Search Everywhere Ecosystem (SEO, AEO, GEO, AIO, SXO) — SEO & GEO Studio",
};

export default function SearchEverywherePage() {
  return <SearchEverywhereClient />;
}
