import {
  AFFILIATE_HTML_SIGNATURES,
  AFFILIATE_URL_PATTERNS,
  BAD_DOMAIN_KEYWORDS,
  BAD_TLDS,
  BOUNDARY_KEYWORD_PATTERNS,
  CRAWL_TIMEOUT_MS,
  HIGH_AUTHORITY_MIN,
  MAX_REDIRECT_HOPS,
  PARKED_AND_AFFILIATE_HOST_PATTERNS,
  PARKED_HTML_SIGNATURES,
} from './config';

export type DomainCrawlClassification =
  | 'verified_safe'
  | 'bot_blocked_review'
  | 'unsafe_or_dead';

export interface DomainCrawlResult {
  domain: string;
  classification?: DomainCrawlClassification;
  isValidWebsite: boolean;
  httpStatus: number | null;
  pageTitle: string;
  finalUrl?: string | null;
  redirectChain?: string[];
  rejectionReason: string | null;
}

export interface CrawlDomainOptions {
  timeoutMs?: number;
  ascore?: number;
  maxRedirects?: number;
  fetchImpl?: typeof fetch;
}

export type DomainValidatorFn = (
  domain: string,
  options?: CrawlDomainOptions
) => Promise<DomainCrawlResult>;

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export function checkStaticBrandSafety(domain: string, category = ''): string | null {
  const lower = `${domain} ${category}`.toLowerCase();

  for (const tld of BAD_TLDS) {
    if (domain.toLowerCase().endsWith(tld)) {
      return `Blocked high-risk TLD (${tld})`;
    }
  }

  for (const kw of BAD_DOMAIN_KEYWORDS) {
    const boundaryPattern = BOUNDARY_KEYWORD_PATTERNS[kw];
    if (boundaryPattern) {
      // Avoid false positives on real words such as "crackle.com" or "crackerbarrel.com".
      if (boundaryPattern.test(lower)) {
        return `Blocked brand-safety keyword (${kw})`;
      }
      continue;
    }
    if (lower.includes(kw)) {
      return `Blocked brand-safety keyword (${kw})`;
    }
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(domain)) {
    return 'Raw IP host rejected';
  }
  if ((domain.match(/-/g) || []).length >= 4) {
    return 'Spam-like multi-hyphen domain structure';
  }

  return null;
}

export function checkUrlForParkedOrAffiliate(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    for (const pattern of PARKED_AND_AFFILIATE_HOST_PATTERNS) {
      if (host === pattern || host.endsWith(`.${pattern}`)) {
        return `Redirected to parked/affiliate host (${host})`;
      }
    }

    const staticIssue = checkStaticBrandSafety(host);
    if (staticIssue) {
      return `Redirected to unsafe host (${staticIssue})`;
    }

    const fullPath = `${parsed.pathname}${parsed.search}`;
    for (const regex of AFFILIATE_URL_PATTERNS) {
      if (regex.test(fullPath)) {
        return `Redirected to parked/affiliate URL (${parsed.hostname}${parsed.pathname})`;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function extractMetaRefreshUrl(html: string, baseUrl: string): string | null {
  // Match both attribute orders: http-equiv="refresh" content="0;url=..." and content="..." http-equiv="refresh"
  const metaTagRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaTagRegex.exec(html)) !== null) {
    const tag = match[0];
    if (!/http-equiv\s*=\s*["']?refresh["']?/i.test(tag)) continue;
    const contentMatch = tag.match(/content\s*=\s*["']([^"']+)["']/i);
    if (!contentMatch?.[1]) continue;
    const urlMatch = contentMatch[1].match(/url\s*=\s*['"]?([^'";\s]+)['"]?/i);
    if (!urlMatch?.[1]) continue;
    try {
      return new URL(urlMatch[1].trim(), baseUrl).toString();
    } catch {
      return null;
    }
  }
  return null;
}

export function resolveCrawlClassification(
  crawl: DomainCrawlResult | undefined,
  ascore?: number
): DomainCrawlClassification {
  if (!crawl) return 'unsafe_or_dead';
  if (crawl.classification) {
    if (
      crawl.classification === 'bot_blocked_review' &&
      ascore !== undefined &&
      ascore < HIGH_AUTHORITY_MIN
    ) {
      return 'unsafe_or_dead';
    }
    return crawl.classification;
  }
  if (crawl.isValidWebsite) return 'verified_safe';
  if (
    (crawl.httpStatus === 403 || crawl.httpStatus === 429) &&
    (ascore === undefined || ascore >= HIGH_AUTHORITY_MIN)
  ) {
    return 'bot_blocked_review';
  }
  return 'unsafe_or_dead';
}

export async function crawlAndValidateDomain(
  domain: string,
  timeoutOrOptions: number | CrawlDomainOptions = CRAWL_TIMEOUT_MS
): Promise<DomainCrawlResult> {
  const opts: CrawlDomainOptions =
    typeof timeoutOrOptions === 'number'
      ? { timeoutMs: timeoutOrOptions }
      : timeoutOrOptions;

  const timeoutMs = opts.timeoutMs ?? CRAWL_TIMEOUT_MS;
  const maxRedirects = opts.maxRedirects ?? MAX_REDIRECT_HOPS;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const isHighAuthority = opts.ascore === undefined || opts.ascore >= HIGH_AUTHORITY_MIN;

  const staticBlock = checkStaticBrandSafety(domain);
  if (staticBlock) {
    return {
      domain,
      classification: 'unsafe_or_dead',
      isValidWebsite: false,
      httpStatus: null,
      pageTitle: '',
      finalUrl: null,
      redirectChain: [],
      rejectionReason: staticBlock,
    };
  }

  const candidateUrls = [`https://${domain}`, `http://${domain}`];
  let bestBotBlock: { status: number; finalUrl: string; chain: string[] } | null = null;
  let lastHttpError: { status: number; finalUrl: string; chain: string[] } | null = null;

  for (const startUrl of candidateUrls) {
    const chain: string[] = [];
    const visited = new Set<string>();
    let currentUrl = startUrl;
    let hops = 0;

    while (hops <= maxRedirects) {
      if (visited.has(currentUrl)) {
        return {
          domain,
          classification: 'unsafe_or_dead',
          isValidWebsite: false,
          httpStatus: null,
          pageTitle: '',
          finalUrl: currentUrl,
          redirectChain: chain,
          rejectionReason: 'Redirect loop detected',
        };
      }
      visited.add(currentUrl);
      chain.push(currentUrl);

      const urlRisk = checkUrlForParkedOrAffiliate(currentUrl);
      if (urlRisk) {
        return {
          domain,
          classification: 'unsafe_or_dead',
          isValidWebsite: false,
          httpStatus: null,
          pageTitle: '',
          finalUrl: currentUrl,
          redirectChain: chain,
          rejectionReason: urlRisk,
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetchImpl(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: BROWSER_HEADERS,
        });
        clearTimeout(timer);

        // Handle HTTP 3xx redirect hops
        if (REDIRECT_STATUSES.has(response.status)) {
          const location = response.headers.get('location');
          if (!location) {
            lastHttpError = { status: response.status, finalUrl: currentUrl, chain: [...chain] };
            break;
          }
          const nextUrl = new URL(location, currentUrl).toString();
          const nextRisk = checkUrlForParkedOrAffiliate(nextUrl);
          if (nextRisk) {
            chain.push(nextUrl);
            return {
              domain,
              classification: 'unsafe_or_dead',
              isValidWebsite: false,
              httpStatus: response.status,
              pageTitle: '',
              finalUrl: nextUrl,
              redirectChain: chain,
              rejectionReason: nextRisk,
            };
          }
          currentUrl = nextUrl;
          hops++;
          continue;
        }

        // Handle bot protection (403 / 429)
        if (response.status === 403 || response.status === 429) {
          bestBotBlock = { status: response.status, finalUrl: currentUrl, chain: [...chain] };
          break;
        }

        // Handle other 4xx/5xx errors
        if (response.status >= 400) {
          lastHttpError = { status: response.status, finalUrl: currentUrl, chain: [...chain] };
          break;
        }

        const contentType = response.headers.get('content-type') || '';
        if (
          contentType &&
          !contentType.includes('text/html') &&
          !contentType.includes('application/xhtml')
        ) {
          return {
            domain,
            classification: 'unsafe_or_dead',
            isValidWebsite: false,
            httpStatus: response.status,
            pageTitle: '',
            finalUrl: currentUrl,
            redirectChain: chain,
            rejectionReason: `Non-HTML content-type (${contentType})`,
          };
        }

        const htmlSnippet = (await response.text()).slice(0, 32_768);

        // Check for HTML meta-refresh redirects
        const metaTarget = extractMetaRefreshUrl(htmlSnippet, currentUrl);
        if (metaTarget && metaTarget !== currentUrl && !visited.has(metaTarget)) {
          const metaRisk = checkUrlForParkedOrAffiliate(metaTarget);
          if (metaRisk) {
            chain.push(metaTarget);
            return {
              domain,
              classification: 'unsafe_or_dead',
              isValidWebsite: false,
              httpStatus: response.status,
              pageTitle: '',
              finalUrl: metaTarget,
              redirectChain: chain,
              rejectionReason: `Meta refresh ${metaRisk}`,
            };
          }
          if (hops < maxRedirects) {
            currentUrl = metaTarget;
            hops++;
            continue;
          }
        }

        const lowerHtml = htmlSnippet.toLowerCase();

        for (const sig of PARKED_HTML_SIGNATURES) {
          if (lowerHtml.includes(sig)) {
            return {
              domain,
              classification: 'unsafe_or_dead',
              isValidWebsite: false,
              httpStatus: response.status,
              pageTitle: '',
              finalUrl: currentUrl,
              redirectChain: chain,
              rejectionReason: `Parked or for-sale domain (${sig})`,
            };
          }
        }

        for (const sig of AFFILIATE_HTML_SIGNATURES) {
          if (lowerHtml.includes(sig)) {
            return {
              domain,
              classification: 'unsafe_or_dead',
              isValidWebsite: false,
              httpStatus: response.status,
              pageTitle: '',
              finalUrl: currentUrl,
              redirectChain: chain,
              rejectionReason: `Parked or affiliate landing page (${sig})`,
            };
          }
        }

        for (const kw of BAD_DOMAIN_KEYWORDS) {
          if (lowerHtml.includes(kw)) {
            return {
              domain,
              classification: 'unsafe_or_dead',
              isValidWebsite: false,
              httpStatus: response.status,
              pageTitle: '',
              finalUrl: currentUrl,
              redirectChain: chain,
              rejectionReason: `Unsafe page content (${kw})`,
            };
          }
        }

        const titleMatch = htmlSnippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const pageTitle = titleMatch?.[1]
          ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 140)
          : '';

        return {
          domain,
          classification: 'verified_safe',
          isValidWebsite: true,
          httpStatus: response.status,
          pageTitle,
          finalUrl: currentUrl,
          redirectChain: chain,
          rejectionReason: null,
        };
      } catch {
        clearTimeout(timer);
        break;
      }
    }

    if (hops > maxRedirects) {
      return {
        domain,
        classification: 'unsafe_or_dead',
        isValidWebsite: false,
        httpStatus: null,
        pageTitle: '',
        finalUrl: currentUrl,
        redirectChain: chain,
        rejectionReason: `Exceeded max redirect hops (${maxRedirects})`,
      };
    }
  }

  if (bestBotBlock) {
    const classification: DomainCrawlClassification = isHighAuthority
      ? 'bot_blocked_review'
      : 'unsafe_or_dead';
    return {
      domain,
      classification,
      isValidWebsite: false,
      httpStatus: bestBotBlock.status,
      pageTitle: '',
      finalUrl: bestBotBlock.finalUrl,
      redirectChain: bestBotBlock.chain,
      rejectionReason:
        classification === 'bot_blocked_review'
          ? `HTTP ${bestBotBlock.status} bot protection on high-authority domain (manual review)`
          : `HTTP ${bestBotBlock.status} blocked`,
    };
  }

  if (lastHttpError) {
    return {
      domain,
      classification: 'unsafe_or_dead',
      isValidWebsite: false,
      httpStatus: lastHttpError.status,
      pageTitle: '',
      finalUrl: lastHttpError.finalUrl,
      redirectChain: lastHttpError.chain,
      rejectionReason: `HTTP ${lastHttpError.status}`,
    };
  }

  return {
    domain,
    classification: 'unsafe_or_dead',
    isValidWebsite: false,
    httpStatus: null,
    pageTitle: '',
    finalUrl: null,
    redirectChain: [],
    rejectionReason: 'Unreachable / timeout / DNS or TLS failure',
  };
}

export async function crawlDomainsBatch(
  domains: string[],
  validator: DomainValidatorFn = crawlAndValidateDomain,
  concurrency = 16,
  onProgress?: (completed: number, total: number, domain: string) => void,
  domainScores?: Map<string, number>
): Promise<Map<string, DomainCrawlResult>> {
  const unique = Array.from(new Set(domains));
  const results = new Map<string, DomainCrawlResult>();
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (cursor < unique.length) {
      const idx = cursor++;
      const domain = unique[idx];
      if (!domain) continue;
      const ascore = domainScores?.get(domain);
      const res = await validator(domain, ascore !== undefined ? { ascore } : undefined);
      results.set(domain, res);
      completed++;
      onProgress?.(completed, unique.length, domain);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(unique.length, 1)) }, () =>
      unique.length > 0 ? worker() : Promise.resolve()
    )
  );
  return results;
}
