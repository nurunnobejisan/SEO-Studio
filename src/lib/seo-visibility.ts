/**
 * Client-side mirror of `is_brand_hosted_hotel()` in
 * `api/seo_visibility_report.py`. It only explains the Auto-Detect choice in
 * the UI; the Python builder remains the source of truth for slide inclusion.
 */

export const BRAND_HOSTED_DOMAINS = [
  "marriott.com",
  "hilton.com",
  "hyatt.com",
  "ihg.com",
  "wyndhamhotels.com",
  "choicehotels.com",
  "bestwestern.com",
  "radissonhotels.com",
  "accor.com",
  "fourseasons.com",
  "omnihotels.com",
  "loewshotels.com",
  "sonesta.com",
  "druryhotels.com",
  "extendedstayamerica.com",
  "motel6.com",
  "redroof.com",
  "ritzcarlton.com",
  "starwoodhotels.com",
  "stayhgi.com",
] as const;

export const CHAIN_BRANDS = [
  "marriott", "mariott", "marriot", "bonvoy", "ihg", "hilton", "hyatt",
  "edition", "ritz carlton", "ritz-carlton", "luxury collection", "st regis", "st. regis",
  "w hotels", "w hotel", "sheraton", "delta hotels", "westin", "le meridien", "le méridien",
  "renaissance", "renassance", "renaisance", "autograph collection", "tribute portfolio",
  "design hotels", "gaylord", "courtyard", "four points", "springhill suites", "fairfield",
  "ac hotels", "ac hotel", "citizenm", "aloft", "moxy", "protea", "residence inn",
  "towneplace suites", "element", "six senses", "regent", "intercontinental", "vignette",
  "kimpton", "hotel indigo", "crowne plaza", "even hotels", "voco", "holiday inn",
  "avid hotels", "staybridge suites", "candlewood suites", "waldorf astoria", "lxr", "conrad",
  "nomad", "signia", "canopy", "curio collection", "graduate", "doubletree",
  "tapestry collection", "embassy suites", "tempo", "motto", "hampton", "tru", "spark",
  "homewood suites", "home2 suites", "hilton garden inn", "park hyatt", "alila", "miraval",
  "andaz", "thompson", "the standard", "dream hotels", "grand hyatt", "hyatt regency",
  "hyatt centric", "hyatt place", "hyatt house", "urcove", "zoetry", "zoëtry",
  "secrets resorts", "best western", "wyndham", "baymont", "days inn", "super 8",
  "la quinta", "ramada", "comfort inn", "comfort suites", "quality inn", "sleep inn",
  "clarion", "econo lodge", "rodeway inn", "cambria", "radisson", "country inn", "sonesta",
  "red roof", "motel 6", "drury", "omni", "loews", "four seasons", "fairmont", "sofitel",
  "novotel", "ibis", "mercure", "mandarin oriental", "peninsula", "rosewood", "langham",
  "hard rock", "margaritaville", "virgin hotels", "ace hotel", "1 hotel", "proper hotel",
  "pendry", "montage", "auberge", "provenance", "mcmenamins", "oxford suites", "shilo inn",
] as const;

function hostname(raw: string): string {
  try {
    const url = raw.includes("://") ? raw : `https://${raw}`;
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isBrandHostedUrl(rawUrl: string): boolean {
  const host = hostname(rawUrl);
  if (!host) return false;
  return BRAND_HOSTED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** `true` = brand-hosted (omit slide 5); `false` = vanity site (keep slide 5). */
export function detectBrandHosted(input: { name?: string | null; url?: string | null }): boolean {
  const url = (input.url ?? "").trim();
  if (url) return isBrandHostedUrl(url);

  const normalizedName = (input.name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  return CHAIN_BRANDS.some((brand) => {
    const needle = brand.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
    return needle ? new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(normalizedName) : false;
  });
}
