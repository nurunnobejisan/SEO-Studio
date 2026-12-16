export interface BrandProfile {
  id: string;
  agencyName: string;
  clientName: string;
  primaryHex: string;
  accentHex: string;
  footerNote: string;
}

const KEY = "seo-studio:brand-profiles";

export function loadBrandProfiles(): BrandProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as BrandProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveBrandProfile(profile: BrandProfile): void {
  if (typeof window === "undefined") return;
  const all = loadBrandProfiles().filter((p) => p.id !== profile.id);
  all.unshift(profile);
  window.localStorage.setItem(KEY, JSON.stringify(all));
}
