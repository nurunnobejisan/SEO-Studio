export interface FleetSnapshot {
  id: string;
  domain: string;
  crawledAt: string;
  httpStatus: number;
  overallScore: number;
  geoScore: number;
  title: string;
  canonical: string;
  robotsMeta: string;
  htmlLang: string;
  h1Count: number;
  jsonLdTypes: string[];
  llmsTxtPresent: boolean;
  provenance: "measured";
}

const STORAGE_KEY = "seo-studio:fleet-snapshots";

export function loadFleetSnapshots(): FleetSnapshot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FleetSnapshot[]) : [];
  } catch {
    return [];
  }
}

export function saveFleetSnapshot(snap: FleetSnapshot): void {
  if (typeof window === "undefined") return;
  const all = loadFleetSnapshots();
  all.unshift(snap);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all.slice(0, 500)));
}
