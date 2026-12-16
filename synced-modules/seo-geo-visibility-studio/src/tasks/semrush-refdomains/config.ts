export interface RefDomainColumnConfig {
  domain: string[];
  ascore: string[];
  backlinks: string[];
  firstSeen: string[];
  lastSeen: string[];
  lostDate: string[];
  status: string[];
  country: string[];
  category: string[];
}

export const REFDOMAIN_HEADER_ALIASES: RefDomainColumnConfig = {
  domain: ['domain', 'referring domain', 'root domain', 'source domain', 'target url'],
  ascore: ['ascore', 'authority score', 'domain ascore', 'as', 'authority'],
  backlinks: ['backlinks', 'links', 'total backlinks', 'backlinks count'],
  firstSeen: ['first seen', 'first_seen', 'discovered', 'new date'],
  lastSeen: ['last seen', 'last_seen', 'updated'],
  lostDate: ['lost', 'lost date', 'lost_date', 'date lost'],
  status: ['status', 'type', 'link status', 'state'],
  country: ['country', 'ip country'],
  category: ['category', 'categories', 'niche'],
};

export const MIN_AUTHORITY_SCORE = 6; // Strict > 6 (keeps 7+)
export const HIGH_AUTHORITY_MIN = 20;
export const HIGH_AUTHORITY_MAX = 100;
export const CRAWL_TIMEOUT_MS = 8000;
export const MAX_REDIRECT_HOPS = 6;

export type ReportingWindowMode = 'auto' | 'mom' | 'qoq' | 'yoy' | 'custom';

export interface ReportingWindow {
  mode: ReportingWindowMode;
  startDate?: string;
  endDate?: string;
}

export interface ResolvedReportingWindow {
  mode: ReportingWindowMode;
  startDate: string;
  endDate: string;
  label: string;
}

export const BAD_DOMAIN_KEYWORDS = [
  'casino', 'poker', 'betting', 'slots', 'gambling', 'jackpot',
  'porn', 'xxx', 'escort', 'adult', 'nsfw', 'camgirl',
  'viagra', 'cialis', 'pharmacy-online', 'payday-loan',
  'warez', 'crack', 'keygen', 'hack-tool', 'phishing',
  'seo-link-farm', 'pbn-', 'buy-backlinks', 'link-directory-spam',
];

/**
 * Keywords that also appear inside legitimate words ("crack" in "crackle.com" or
 * "crackerbarrel.com"), so they are matched as whole words (or hyphenated terms) only.
 */
export const BOUNDARY_KEYWORD_PATTERNS: Record<string, RegExp> = {
  crack: /(?:^|[^a-z0-9])cracks?(?:ed)?(?:[^a-z0-9]|$)/i,
};

export const BAD_TLDS = ['.tk', '.ml', '.ga', '.cf', '.gq', '.xyz', '.top', '.click', '.loan'];

export const PARKED_HTML_SIGNATURES = [
  'this domain is for sale',
  'buy this domain',
  'domain is parked',
  'parked free, courtesy of',
  'hugedomains.com',
  'sedoparking.com',
  'dan.com/buy-domain',
  'godaddy.com/domainsearch',
  'afternic.com',
  'bodis.com',
  'parkingcrew.net',
  'domainmarket.com',
];

export const PARKED_AND_AFFILIATE_HOST_PATTERNS = [
  'sedoparking.com',
  'hugedomains.com',
  'dan.com',
  'afternic.com',
  'bodis.com',
  'parkingcrew.net',
  'cashparking.com',
  'above.com',
  'domainmarket.com',
  'buydomains.com',
  'undeveloped.com',
  'clickbank.net',
  'hop.clickbank.net',
  'doubleclick.net',
  'popads.net',
  'propellerads.com',
];

export const AFFILIATE_URL_PATTERNS = [
  /[?&](?:aff_id|affiliate_id|clickid|click_id|subid|partner_id)=/i,
  /\/(?:domainsearch|buy-domain|parked|for-sale)\b/i,
];

export const AFFILIATE_HTML_SIGNATURES = [
  'sponsored listings',
  'related searches',
  'inquire about this domain',
  'redirecting you to our partner',
];

export const EXCEL_THEME = {
  headerFill: 'FF1B365D', // Deep Hospitality Navy
  subHeaderFill: 'FF2C5282',
  zebraFill: 'FFF7FAFC',
  accentGreenFill: 'FFE6FFFA',
  accentRedFill: 'FFFFF5F5',
  borderColor: 'FFD9E2EC',
  fontFamily: 'Calibri',
};
