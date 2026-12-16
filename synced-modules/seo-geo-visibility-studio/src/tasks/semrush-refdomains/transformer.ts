import {
  HIGH_AUTHORITY_MAX,
  HIGH_AUTHORITY_MIN,
  MIN_AUTHORITY_SCORE,
  ReportingWindow,
  ReportingWindowMode,
  ResolvedReportingWindow,
} from './config';
import {
  checkStaticBrandSafety,
  DomainCrawlClassification,
  DomainCrawlResult,
  resolveCrawlClassification,
} from './crawler';
import { RawRefDomainRow } from './parser';

export type { ReportingWindow, ReportingWindowMode, ResolvedReportingWindow };

export interface CleanRefDomainRecord {
  domain: string;
  ascore: number;
  backlinks: number | null;
  firstSeen: string;
  lastSeen: string;
  status: 'New' | 'Active' | 'Lost' | 'Bot-Blocked Review';
  classification?: DomainCrawlClassification;
  httpStatus: number | null;
  pageTitle: string;
  rejectionReason?: string | null;
  redirectChain?: string[];
}

export interface Slide3BacklinkSummary {
  propertyName: string;
  projectStartBacklinks: number | null;
  projectEndBacklinks: number | null;
  backlinksGain: number | null;
  projectStartRefDomains: number | null;
  projectEndRefDomains: number;
  refDomainsGain: number | null;
  highAuthorityCount20to100: number;
  topNewReferringDomains: string[];
  topLostReferringDomains2025: string[];
  topLostReferringDomains?: string[];
  progressAnalysisText: string;
  excludedLowAscoreCount: number;
  excludedBadOrDeadCount: number;
  botBlockedReviewCount?: number;
  reportingWindow?: ResolvedReportingWindow;
}

export interface RefDomainsTransformOutput {
  activeAndNewDomains: CleanRefDomainRecord[];
  botBlockedReviewDomains: CleanRefDomainRecord[];
  lostDomains: CleanRefDomainRecord[];
  /** @deprecated Use `lostDomains` (kept as alias for backward compatibility). */
  lostDomains2025: CleanRefDomainRecord[];
  reportingWindow: ResolvedReportingWindow;
  slide3Summary: Slide3BacklinkSummary;
}

export type LastSeenFallbackMode = 'when-empty' | 'pad-to-3' | 'off';

export interface TransformRefDomainsOptions {
  startBacklinks?: number | null;
  startRefDomains?: number | null;
  lastSeenFallback?: LastSeenFallbackMode;
  reportingWindow?: ReportingWindow;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(val: string | null | undefined): val is string {
  if (!val || !ISO_DATE_RE.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime());
}

function formatIsoDateUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function subtractMonthsIso(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const origDay = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)
  ).getUTCDate();
  d.setUTCDate(Math.min(origDay, lastDayOfTargetMonth));
  return formatIsoDateUtc(d);
}

export function inferLatestTimestamp(rawRows: RawRefDomainRow[]): string {
  let latest: string | null = null;
  for (const row of rawRows) {
    for (const candidate of [row.lostDate, row.lastSeen, row.firstSeen]) {
      if (isValidIsoDate(candidate)) {
        if (!latest || candidate > latest) {
          latest = candidate;
        }
      }
    }
  }
  return latest ?? formatIsoDateUtc(new Date());
}

export function resolveReportingWindow(
  rawRows: RawRefDomainRow[],
  window?: ReportingWindow
): ResolvedReportingWindow {
  const mode: ReportingWindowMode = window?.mode ?? 'auto';
  const anchorEnd = isValidIsoDate(window?.endDate)
    ? window!.endDate!
    : inferLatestTimestamp(rawRows);

  if (mode === 'custom') {
    const endDate = anchorEnd;
    const startDate = isValidIsoDate(window?.startDate)
      ? window!.startDate!
      : subtractMonthsIso(endDate, 12);
    const orderedStart = startDate <= endDate ? startDate : endDate;
    const orderedEnd = startDate <= endDate ? endDate : startDate;
    return {
      mode: 'custom',
      startDate: orderedStart,
      endDate: orderedEnd,
      label: `${orderedStart} to ${orderedEnd}`,
    };
  }

  if (mode === 'mom') {
    const startDate = subtractMonthsIso(anchorEnd, 1);
    return {
      mode: 'mom',
      startDate,
      endDate: anchorEnd,
      label: `MoM (${startDate} to ${anchorEnd})`,
    };
  }

  if (mode === 'qoq') {
    const startDate = subtractMonthsIso(anchorEnd, 3);
    return {
      mode: 'qoq',
      startDate,
      endDate: anchorEnd,
      label: `QoQ (${startDate} to ${anchorEnd})`,
    };
  }

  if (mode === 'yoy') {
    const startDate = subtractMonthsIso(anchorEnd, 12);
    return {
      mode: 'yoy',
      startDate,
      endDate: anchorEnd,
      label: `YoY (${startDate} to ${anchorEnd})`,
    };
  }

  // auto mode: infer trailing 12-month active window ending on the latest CSV timestamp
  const startDate = subtractMonthsIso(anchorEnd, 12);
  return {
    mode: 'auto',
    startDate,
    endDate: anchorEnd,
    label: `Auto (${startDate} to ${anchorEnd})`,
  };
}

export function isDateInReportingWindow(
  dateStr: string | null,
  window: ResolvedReportingWindow
): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  return dateStr >= window.startDate && dateStr <= window.endDate;
}

export function transformRefDomains(
  propertyName: string,
  rawRows: RawRefDomainRow[],
  crawlMap: Map<string, DomainCrawlResult>,
  baseline?: TransformRefDomainsOptions
): RefDomainsTransformOutput {
  const resolvedWindow = resolveReportingWindow(rawRows, baseline?.reportingWindow);

  let excludedLowAscoreCount = 0;
  let excludedBadOrDeadCount = 0;

  const activeAndNewDomains: CleanRefDomainRecord[] = [];
  const botBlockedReviewDomains: CleanRefDomainRecord[] = [];
  const lostDomains: CleanRefDomainRecord[] = [];
  const lastSeenFallbackPool: Array<{
    record: CleanRefDomainRecord;
    isDead: boolean;
    inWindow: boolean;
  }> = [];

  for (const row of rawRows) {
    // Rule 1: Exclude Domain ascore <= 6 (strictly require > 6)
    if (row.ascore === null || row.ascore <= MIN_AUTHORITY_SCORE) {
      excludedLowAscoreCount++;
      continue;
    }

    // Rule 2: Brand safety check (applies to active, bot-blocked, and lost domains)
    const staticReason = checkStaticBrandSafety(row.domain, row.category);
    if (staticReason) {
      excludedBadOrDeadCount++;
      continue;
    }

    const isLostStatus = row.status.toLowerCase().includes('lost') || Boolean(row.lostDate);
    const effectiveLostDate = row.lostDate || (isLostStatus ? row.lastSeen : null);

    // Route Lost Referring Domains within the dynamic reporting window
    if (isLostStatus && isDateInReportingWindow(effectiveLostDate, resolvedWindow)) {
      lostDomains.push({
        domain: row.domain,
        ascore: row.ascore,
        backlinks: row.backlinks,
        firstSeen: row.firstSeen ?? '',
        lastSeen: effectiveLostDate ?? '',
        status: 'Lost',
        httpStatus: null,
        pageTitle: '',
      });
      continue;
    }

    // Skip lost domains outside the active reporting window
    if (isLostStatus) continue;

    // Rule 3: Active/New domains undergo 3-state brand-safety crawl classification
    const crawl = crawlMap.get(row.domain);
    const classification = resolveCrawlClassification(crawl, row.ascore);

    if (classification === 'bot_blocked_review') {
      botBlockedReviewDomains.push({
        domain: row.domain,
        ascore: row.ascore,
        backlinks: row.backlinks,
        firstSeen: row.firstSeen ?? '',
        lastSeen: row.lastSeen ?? '',
        status: 'Bot-Blocked Review',
        classification,
        httpStatus: crawl?.httpStatus ?? null,
        pageTitle: crawl?.pageTitle ?? '',
        rejectionReason: crawl?.rejectionReason ?? 'HTTP 403/429 bot protection',
        redirectChain: crawl?.redirectChain,
      });
      continue;
    }

    const isDeadOrUnreachable = classification !== 'verified_safe';

    if (row.lastSeen) {
      const reasonLower = crawl?.rejectionReason?.toLowerCase() ?? '';
      const isParkedOrUnsafe =
        reasonLower.includes('parked') ||
        reasonLower.includes('affiliate') ||
        reasonLower.includes('unsafe');
      if (!isParkedOrUnsafe) {
        lastSeenFallbackPool.push({
          record: {
            domain: row.domain,
            ascore: row.ascore,
            backlinks: row.backlinks,
            firstSeen: row.firstSeen ?? '',
            lastSeen: row.lastSeen,
            status: 'Lost',
            httpStatus: null,
            pageTitle: '',
          },
          isDead: isDeadOrUnreachable,
          inWindow: isDateInReportingWindow(row.lastSeen, resolvedWindow),
        });
      }
    }

    if (isDeadOrUnreachable) {
      excludedBadOrDeadCount++;
      continue;
    }

    const isNew =
      row.status.toLowerCase().includes('new') ||
      isDateInReportingWindow(row.firstSeen, resolvedWindow);

    activeAndNewDomains.push({
      domain: row.domain,
      ascore: row.ascore,
      backlinks: row.backlinks,
      firstSeen: row.firstSeen ?? '',
      lastSeen: row.lastSeen ?? '',
      status: isNew ? 'New' : 'Active',
      classification: 'verified_safe',
      httpStatus: crawl?.httpStatus ?? null,
      pageTitle: crawl?.pageTitle ?? '',
      redirectChain: crawl?.redirectChain,
    });
  }

  // Deterministic sort: Authority Score DESC, then Backlinks DESC, then Domain ASC
  const sorter = (a: CleanRefDomainRecord, b: CleanRefDomainRecord) =>
    b.ascore - a.ascore ||
    (b.backlinks ?? 0) - (a.backlinks ?? 0) ||
    a.domain.localeCompare(b.domain);

  activeAndNewDomains.sort(sorter);
  botBlockedReviewDomains.sort(sorter);
  lostDomains.sort(sorter);

  // Fallback option: push up to 3 stale domains from "Last seen" when no explicit Lost URLs are found (or when padding to 3)
  const fallbackMode: LastSeenFallbackMode = baseline?.lastSeenFallback ?? 'when-empty';
  const shouldApplyFallback =
    (fallbackMode === 'when-empty' && lostDomains.length === 0) ||
    (fallbackMode === 'pad-to-3' && lostDomains.length < 3);

  if (shouldApplyFallback && lastSeenFallbackPool.length > 0) {
    const existingLost = new Set(lostDomains.map((d) => d.domain));
    const sortedCandidates = [...lastSeenFallbackPool]
      .filter((c) => !existingLost.has(c.record.domain))
      .sort((a, b) => {
        // 1. Prefer unreachable/dead domains first
        if (a.isDead !== b.isDead) return a.isDead ? -1 : 1;
        // 2. Earliest Last Seen date (most stale = most likely lost)
        const dateCmp = a.record.lastSeen.localeCompare(b.record.lastSeen);
        if (dateCmp !== 0) return dateCmp;
        // 3. Higher Authority Score
        return b.record.ascore - a.record.ascore;
      });

    const needed = Math.max(0, 3 - lostDomains.length);
    for (const candidate of sortedCandidates.slice(0, needed)) {
      lostDomains.push(candidate.record);
    }
    lostDomains.sort(sorter);
  }

  const highAuthorityCount20to100 = activeAndNewDomains.filter(
    (d) => d.ascore >= HIGH_AUTHORITY_MIN && d.ascore <= HIGH_AUTHORITY_MAX
  ).length;

  const endRefDomains = activeAndNewDomains.length;
  const endBacklinks = activeAndNewDomains.reduce((sum, d) => sum + (d.backlinks ?? 0), 0);

  const startBacklinks = baseline?.startBacklinks ?? null;
  const startRefDomains = baseline?.startRefDomains ?? null;
  const backlinksGain = startBacklinks !== null ? endBacklinks - startBacklinks : null;
  const refDomainsGain = startRefDomains !== null ? endRefDomains - startRefDomains : null;

  const newCandidates = activeAndNewDomains.filter((d) => d.status === 'New');
  const topNewPool = newCandidates.length >= 3 ? newCandidates : activeAndNewDomains;
  const topNewReferringDomains = topNewPool.slice(0, 3).map((d) => d.domain);
  const topLostReferringDomains = lostDomains.slice(0, 3).map((d) => d.domain);

  const periodPhrase = resolvedWindow.label;

  const progressAnalysisText = (() => {
    const botNote =
      botBlockedReviewDomains.length > 0
        ? ` An additional ${botBlockedReviewDomains.length} high-authority domain${botBlockedReviewDomains.length === 1 ? '' : 's'} returned HTTP 403/429 bot protection and ${botBlockedReviewDomains.length === 1 ? 'was' : 'were'} routed to manual review.`
        : '';

    if (startBacklinks !== null && startRefDomains !== null) {
      const blDelta = backlinksGain ?? 0;
      const rdDelta = refDomainsGain ?? 0;

      const blVerb = blDelta > 0 ? 'increased' : blDelta < 0 ? 'decreased' : 'remained stable';
      const blChange =
        blDelta > 0
          ? `a gain of ${blDelta} backlinks`
          : blDelta < 0
            ? `a decrease of ${Math.abs(blDelta)} backlinks`
            : 'no net change in backlinks';
      const blSentence =
        blDelta === 0
          ? `During the ${periodPhrase} reporting period, total backlinks ${blVerb} at ${endBacklinks}, representing ${blChange}.`
          : `During the ${periodPhrase} reporting period, total backlinks ${blVerb} from ${startBacklinks} to ${endBacklinks}, representing ${blChange}.`;

      const rdVerb = rdDelta > 0 ? 'grew' : rdDelta < 0 ? 'declined' : 'remained stable';
      const rdChange =
        rdDelta > 0
          ? `an increase of ${rdDelta} domains`
          : rdDelta < 0
            ? `a decrease of ${Math.abs(rdDelta)} domains`
            : 'no net change in domains';
      const rdSentence =
        rdDelta === 0
          ? `Referring domains ${rdVerb} at ${endRefDomains}, representing ${rdChange}.`
          : `Referring domains ${rdVerb} from ${startRefDomains} to ${endRefDomains}, representing ${rdChange}.`;

      return `${blSentence} ${rdSentence} Notably, ${highAuthorityCount20to100} referring domains have an Authority Score between 20 and 100.${botNote}`;
    }

    return `For the ${periodPhrase} reporting period, ${propertyName} achieved ${endBacklinks} verified backlinks across ${endRefDomains} live, brand-safe referring domains (Authority Score > 6). Notably, ${highAuthorityCount20to100} referring domains have an Authority Score between 20 and 100.${botNote}`;
  })();

  return {
    activeAndNewDomains,
    botBlockedReviewDomains,
    lostDomains,
    lostDomains2025: lostDomains,
    reportingWindow: resolvedWindow,
    slide3Summary: {
      propertyName,
      projectStartBacklinks: startBacklinks,
      projectEndBacklinks: endBacklinks,
      backlinksGain,
      projectStartRefDomains: startRefDomains,
      projectEndRefDomains: endRefDomains,
      refDomainsGain,
      highAuthorityCount20to100,
      topNewReferringDomains,
      topLostReferringDomains2025: topLostReferringDomains,
      topLostReferringDomains,
      progressAnalysisText,
      excludedLowAscoreCount,
      excludedBadOrDeadCount,
      botBlockedReviewCount: botBlockedReviewDomains.length,
      reportingWindow: resolvedWindow,
    },
  };
}
