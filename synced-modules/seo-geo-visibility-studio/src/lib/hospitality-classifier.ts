export type HospitalityChannel =
  | 'Brand Direct'
  | 'OTA'
  | 'Editorial & Press'
  | 'Local & Maps';

export interface HospitalityClassifyOptions {
  propertyDomain?: string | null;
  propertyName?: string | null;
}

export interface ChannelCitationBreakdown {
  brandDirectCitations: number;
  otaCitations: number;
  editorialPressCitations: number;
  localMapsCitations: number;
  totalCitations: number;
  brandDirectPct: number;
  otaPct: number;
  editorialPressPct: number;
  localMapsPct: number;
  directVsOtaSharePct: number;
  taggedDomains: Array<{
    domain: string;
    citations: number;
    channel: HospitalityChannel;
  }>;
}

const OTA_DOMAINS = [
  'booking.com',
  'expedia.com',
  'hotels.com',
  'tripadvisor.com',
  'agoda.com',
  'airbnb.com',
  'kayak.com',
  'priceline.com',
  'orbitz.com',
  'travelocity.com',
  'trivago.com',
  'hotwire.com',
  'vrbo.com',
  'hostelworld.com',
  'hopper.com',
  'hoteltonight.com',
  'trip.com',
  'cheaptickets.com',
  'ebookers.com',
  'lastminute.com',
  'wotif.com',
];

const OTA_PREFIXES = [
  'booking.',
  'expedia.',
  'hotels.',
  'tripadvisor.',
  'agoda.',
  'airbnb.',
  'kayak.',
  'priceline.',
  'trivago.',
];

const LOCAL_AND_MAPS_DOMAINS = [
  'maps.google.com',
  'maps.apple.com',
  'yelp.com',
  'foursquare.com',
  'mapquest.com',
  'waze.com',
  'yellowpages.com',
  'nextdoor.com',
  'chamberofcommerce.com',
  'bbb.org',
  'superpages.com',
  'manta.com',
  'alignable.com',
  'google.com/maps',
  'google.com/travel',
  'bing.com/maps',
  'apple.com/maps',
];

const BRAND_CHAIN_PATTERNS: Array<{ brandKeywords: string[]; domains: string[] }> = [
  { brandKeywords: ['hilton', 'hampton', 'doubletree', 'embassy suites', 'homewood', 'tru by', 'waldorf', 'conrad', 'curio', 'tapestry'], domains: ['hilton.com'] },
  { brandKeywords: ['marriott', 'residence inn', 'courtyard', 'fairfield', 'springhill', 'towneplace', 'sheraton', 'westin', 'renaissance', 'aloft', 'moxy', 'ritz-carlton', 'st. regis', 'w hotel'], domains: ['marriott.com'] },
  { brandKeywords: ['hyatt', 'andaz', 'thompson', 'alila'], domains: ['hyatt.com'] },
  { brandKeywords: ['ihg', 'holiday inn', 'crowne plaza', 'intercontinental', 'indigo', 'staybridge', 'candlewood', 'kimpton'], domains: ['ihg.com'] },
  { brandKeywords: ['wyndham', 'la quinta', 'ramada', 'days inn', 'super 8', 'microtel'], domains: ['wyndhamhotels.com'] },
  { brandKeywords: ['choice hotels', 'comfort inn', 'quality inn', 'cambria', 'clarion', 'radisson'], domains: ['choicehotels.com'] },
  { brandKeywords: ['best western'], domains: ['bestwestern.com'] },
  { brandKeywords: ['accor', 'fairmont', 'sofitel', 'novotel', 'ibis', 'pullman'], domains: ['all.accor.com', 'accor.com', 'fairmont.com'] },
  { brandKeywords: ['four seasons'], domains: ['fourseasons.com'] },
  { brandKeywords: ['omni'], domains: ['omnihotels.com'] },
  { brandKeywords: ['loews'], domains: ['loewshotels.com'] },
  { brandKeywords: ['sonesta'], domains: ['sonesta.com'] },
];

export function normalizeDomainHost(raw: string): { host: string; fullLower: string } {
  const trimmed = raw.trim().toLowerCase();
  const fullLower = trimmed.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const host = (fullLower.split('/')[0] ?? '').split('?')[0]?.split('#')[0]?.trim() ?? '';
  return { host, fullLower };
}

function matchesDomain(host: string, target: string): boolean {
  const cleanTarget = target.toLowerCase().replace(/^www\./, '');
  return host === cleanTarget || host.endsWith(`.${cleanTarget}`);
}

function matchesPropertyBrand(host: string, options?: HospitalityClassifyOptions): boolean {
  if (!host) return false;

  if (options?.propertyDomain) {
    const { host: propHost } = normalizeDomainHost(options.propertyDomain);
    if (propHost && matchesDomain(host, propHost)) {
      return true;
    }
  }

  if (options?.propertyName) {
    const lowerName = options.propertyName.toLowerCase();

    // Check major hospitality brand parent domains if property belongs to that chain
    for (const chain of BRAND_CHAIN_PATTERNS) {
      if (chain.brandKeywords.some((kw) => lowerName.includes(kw))) {
        if (chain.domains.some((d) => matchesDomain(host, d))) {
          return true;
        }
      }
    }

    // Check independent/boutique property name slug match against host
    const slugTokens = lowerName
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !['hotel', 'hotels', 'resort', 'suites', 'inn', 'by', 'the', 'and'].includes(t));

    if (slugTokens.length >= 2) {
      const compactHost = host.replace(/[^a-z0-9]/g, '');
      const matchedTokens = slugTokens.filter((t) => compactHost.includes(t));
      if (matchedTokens.length >= 2) {
        return true;
      }
    }
  }

  return false;
}

export function classifyHospitalityUrl(
  urlOrDomain: string,
  options?: HospitalityClassifyOptions
): HospitalityChannel {
  const { host, fullLower } = normalizeDomainHost(urlOrDomain);
  if (!host) return 'Editorial & Press';

  // 1. Brand Direct takes highest priority
  if (matchesPropertyBrand(host, options)) {
    return 'Brand Direct';
  }

  // 2. OTA check (including Semrush ellipsis-truncated domains like "hotels.co.." or "booking.co..")
  if (
    OTA_DOMAINS.some((d) => matchesDomain(host, d)) ||
    OTA_PREFIXES.some((prefix) => host.startsWith(prefix))
  ) {
    return 'OTA';
  }

  // 3. Local & Maps check (Google Maps, Yelp, Apple Maps, Foursquare, local directories)
  if (
    LOCAL_AND_MAPS_DOMAINS.some((entry) =>
      entry.includes('/') ? fullLower.startsWith(entry) || fullLower.includes(entry) : matchesDomain(host, entry)
    )
  ) {
    return 'Local & Maps';
  }

  // 4. Default: Editorial & Press (travel guides, news, magazines, CVBs, Reddit, Wikipedia)
  return 'Editorial & Press';
}

export function classifyHospitalityKeyword(
  keyword: string,
  options?: HospitalityClassifyOptions
): HospitalityChannel {
  const lower = keyword.toLowerCase();

  if (options?.propertyName) {
    const coreTokens = options.propertyName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !['hotel', 'hotels', 'suites', 'resort', 'by', 'the'].includes(t));
    if (coreTokens.length > 0 && coreTokens.filter((t) => lower.includes(t)).length >= Math.min(2, coreTokens.length)) {
      return 'Brand Direct';
    }
  }

  if (
    /\b(expedia|booking\.com|tripadvisor|hotels\.com|priceline|kayak|agoda|airbnb|trivago|orbitz|hotwire)\b/i.test(
      lower
    )
  ) {
    return 'OTA';
  }

  if (/\b(near me|directions|map|maps|address|phone number|yelp|parking near)\b/i.test(lower)) {
    return 'Local & Maps';
  }

  return 'Editorial & Press';
}

export function summarizeChannelCitations(
  citedDomains: Array<{ domain: string; citations: number }>,
  options?: HospitalityClassifyOptions
): ChannelCitationBreakdown {
  let brandDirectCitations = 0;
  let otaCitations = 0;
  let editorialPressCitations = 0;
  let localMapsCitations = 0;

  const taggedDomains = citedDomains.map((entry) => {
    const channel = classifyHospitalityUrl(entry.domain, options);
    const count = Math.max(0, entry.citations);
    if (channel === 'Brand Direct') brandDirectCitations += count;
    else if (channel === 'OTA') otaCitations += count;
    else if (channel === 'Local & Maps') localMapsCitations += count;
    else editorialPressCitations += count;

    return {
      domain: entry.domain,
      citations: count,
      channel,
    };
  });

  const totalCitations =
    brandDirectCitations + otaCitations + editorialPressCitations + localMapsCitations;

  const pct = (n: number) =>
    totalCitations > 0 ? Math.round((n / totalCitations) * 1000) / 10 : 0;

  const directPlusOta = brandDirectCitations + otaCitations;
  const directVsOtaSharePct =
    directPlusOta > 0 ? Math.round((brandDirectCitations / directPlusOta) * 1000) / 10 : 0;

  return {
    brandDirectCitations,
    otaCitations,
    editorialPressCitations,
    localMapsCitations,
    totalCitations,
    brandDirectPct: pct(brandDirectCitations),
    otaPct: pct(otaCitations),
    editorialPressPct: pct(editorialPressCitations),
    localMapsPct: pct(localMapsCitations),
    directVsOtaSharePct,
    taggedDomains,
  };
}
