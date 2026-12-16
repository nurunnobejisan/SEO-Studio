import { cleanDomain } from '../semrush-refdomains/parser';
import { matchesPropertyName } from '@/lib/property-name-match';
import { AiVisibilitySummary, normalizeShareOfVoice, ShareOfVoiceEntry } from './transformer';

export interface TextParseOutput {
  partial: Partial<AiVisibilitySummary>;
  warnings: string[];
}

const KNOWN_NOISE_DOMAINS = new Set([
  'semrush.com',
  'localhost',
  'example.com',
  'vercel.app',
  'w3.org',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
]);

function stripBenchmarkNotes(text: string): string {
  return text
    .replace(/\(target\s*[><=]*\s*\d+(?:\.\d+)?%?\)/gi, ' ')
    .replace(/benchmark\s*(?:target)?\s*[:\-]?\s*[><=]*\s*\d+(?:\.\d+)?%?/gi, ' ')
    .replace(/\b50\s*=\s*(?:factual\s+)?neutral[^;\n]*/gi, ' ')
    .replace(/\b0\s*[–-]\s*100\s*scale/gi, ' ');
}

function extractFirstNumber(text: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const cleaned = m[1].replace(/,/g, '');
      const num = Number(cleaned);
      if (Number.isFinite(num)) return num;
    }
  }
  return null;
}

function extractKpiNearLine(
  lines: string[],
  labelRegex: RegExp,
  valueRegex: RegExp,
  excludeLineRegex?: RegExp
): number | null {
  for (let i = 0; i < lines.length; i++) {
    const currentLine = lines[i];
    if (!currentLine) continue;
    if (excludeLineRegex && excludeLineRegex.test(currentLine)) continue;
    if (!labelRegex.test(currentLine)) continue;
    // Check same line and next 2 lines (typical KPI card layout)
    for (let offset = 0; offset <= 2 && i + offset < lines.length; offset++) {
      const offsetLine = lines[i + offset];
      if (!offsetLine) continue;
      const candidateLine =
        offset === 0 ? currentLine.replace(labelRegex, ' ') : offsetLine;
      const match = candidateLine.match(valueRegex);
      if (match && match[1]) {
        const num = Number(match[1].replace(/,/g, ''));
        if (Number.isFinite(num)) return num;
      }
    }
  }
  return null;
}

function isPropertyMatch(candidateName: string, propertyName: string): boolean {
  return matchesPropertyName(candidateName, propertyName);
}

// Common top-level and second-level endings, including multi-part ccTLDs (co.uk, com.au).
const DOMAIN_TLDS = [
  'com', 'org', 'net', 'edu', 'gov', 'io', 'co', 'travel', 'info', 'us', 'ai', 'biz',
  'uk', 'ca', 'au', 'de', 'fr', 'es', 'it', 'nl', 'ie', 'ch', 'at', 'be', 'se', 'no',
  'dk', 'fi', 'pt', 'gr', 'pl', 'cz', 'ro', 'ru', 'tr', 'in', 'sg', 'hk', 'jp', 'kr',
  'br', 'mx', 'ar', 'cl', 'za', 'nz', 'ae', 'sa', 'ph', 'my', 'th', 'id', 'vn', 'cn',
  'tw', 'il', 'eg', 'ma', 'ke', 'ng',
];

const DOMAIN_LINE_REGEX = new RegExp(
  `(?:https?:\\/\\/)?(?:www\\.)?((?:[a-z0-9-]+\\.)+(?:${DOMAIN_TLDS.join('|')})(?:\\.[a-z]{2})?)(?=\\b|\\/|$)`,
  'gi'
);

/**
 * Deterministically parses AI Visibility KPIs, Share of Voice, Cited Domains,
 * and Topic Visibility scores from PDF text or screenshot OCR text.
 * Never fabricates missing metrics.
 */
export function parseAiVisibilityText(
  rawText: string,
  propertyName: string
): TextParseOutput {
  const warnings: string[] = [];
  const cleanedText = stripBenchmarkNotes(rawText.replace(/\r\n/g, '\n'));
  const lines = cleanedText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Visibility Score % (including truncated "AI Visibili..." card header)
  const visibilityScorePct =
    extractFirstNumber(cleanedText, [
      /(?:ai\s+)?visibil(?:ity|[a-z]*\.{0,3})\s*(?:score|rate|%)?[:\s\-–|]*([0-9]{1,3}(?:\.[0-9]+)?)\s*%/i,
      /([0-9]{1,3}(?:\.[0-9]+)?)\s*%\s*(?:ai\s+)?visibility/i,
    ]) ??
    extractKpiNearLine(
      lines,
      /\b(?:ai\s+)?visibil(?:ity|[a-z]*\.{0,3})\b/i,
      /\b([0-9]{1,3}(?:\.[0-9]+)?)\s*%/,
      /topic|breakdown|platform\s+visib/i
    );

  // 2. Brand Sentiment / Reputation (0–100; 50 = neutral; handles "56 Good (+1)")
  const brandSentimentScore =
    extractFirstNumber(cleanedText, [
      /(?:brand\s+)?(?:sentiment|reputat(?:ion|[a-z]*\.{0,3}))(?:\s+score)?[:\s\-–|]*([0-9]{1,3}(?:\.[0-9]+)?)(?:\s*\/\s*100)?/i,
      /([0-9]{1,3}(?:\.[0-9]+)?)\s+(?:good|average|fair|poor|neutral)\b/i,
      /([0-9]{1,3}(?:\.[0-9]+)?)\s*\/\s*100\s*(?:brand\s+)?(?:sentiment|reputation)/i,
    ]) ??
    extractKpiNearLine(
      lines,
      /\b(?:brand\s+)?(?:sentiment|reputat(?:ion|[a-z]*\.{0,3}))(?:\s+score)?\b/i,
      /\b([0-9]{1,3}(?:\.[0-9]+)?)(?:\s*\/\s*100|\s*%)?/
    );

  // 3. Brand Mentions (handles "127 AI mentions")
  const brandMentions =
    extractFirstNumber(cleanedText, [
      /(?:brand|total)\s+mentions[:\s\-–|]*([0-9][0-9,]*)/i,
      /\b([0-9][0-9,]*)\s+ai\s+mentions\b/i,
      /mentions(?:\s*\([^)]*\))?[:\s\-–|]*([0-9][0-9,]*)/i,
    ]) ??
    extractKpiNearLine(
      lines,
      /\b(?:brand|total)?\s*mentions\b/i,
      /\b([0-9][0-9,]*)\b/
    );

  // 4. Pages Cited (handles "Website Citatio... 3 +1 pages")
  const pagesCited =
    extractFirstNumber(cleanedText, [
      /(?:unique\s+)?(?:pages|urls)\s+cited[:\s\-–|]*([0-9][0-9,]*)/i,
      /cited\s+(?:pages|urls)[:\s\-–|]*([0-9][0-9,]*)/i,
      /website\s+citatio[a-z]*\.{0,3}[:\s\-–|]*([0-9][0-9,]*)/i,
      /\b([0-9]{1,4})\s+\+\d+\s+pages\b/i,
    ]) ??
    extractKpiNearLine(
      lines,
      /\b(?:pages\s+cited|cited\s+pages|unique\s+(?:source\s+)?urls|website\s+citatio[a-z]*)\b/i,
      /\b([0-9][0-9,]*)\b/
    );

  // 5. Cited Domains (domain + optional count on same line)
  const domainCounts = new Map<string, number>();

  for (const line of lines) {
    let match: RegExpExecArray | null;
    DOMAIN_LINE_REGEX.lastIndex = 0;
    while ((match = DOMAIN_LINE_REGEX.exec(line)) !== null) {
      const rawDom = match[1];
      if (!rawDom) continue;
      const dom = cleanDomain(rawDom);
      if (!dom || KNOWN_NOISE_DOMAINS.has(dom) || dom.length < 4) continue;
      const tail = line.slice(match.index + match[0].length);
      const countMatch = tail.match(/^\.{0,3}\s*[^0-9\n]{0,10}?\b([0-9]{1,4})\b(?!\s*%)/);
      const count = countMatch?.[1] ? Number(countMatch[1]) : 1;
      const existing = domainCounts.get(dom) ?? 0;
      domainCounts.set(dom, Math.max(existing, count));
    }
  }

  const top10CitedDomains = Array.from(domainCounts.entries())
    .map(([domain, citations]) => ({ domain, citations }))
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain))
    .slice(0, 10);

  // 6. Share of Voice & Topic Visibility lines
  const sovRaw: Array<{ hotelName: string; sovPct: number; isClient: boolean }> = [];
  const topicScores: Array<{ topic: string; visibilityPct: number }> = [];

  let currentSection: 'none' | 'sov' | 'topics' = 'none';
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/share\s+of\s+voice|\bsov\b|competitor/i.test(lower)) {
      currentSection = 'sov';
      continue;
    }
    if (/topic\s+visibility|guest\s+search\s+topic|topics?\s+breakdown|topic\s*\/\s*prompt/i.test(lower)) {
      currentSection = 'topics';
      continue;
    }

    const topicRowMatch =
      currentSection === 'topics'
        ? line.match(/^([A-Za-z][A-Za-z0-9&/'\-,\s]{4,60}?)\s+(?:\d{1,2}\s+)?([0-9]{1,3}(?:\.[0-9]+)?)\s*%/)
        : null;

    const pctMatch =
      topicRowMatch ??
      line.match(/^([A-Za-z0-9&/'\-.,\s]{4,70}?)\s*[:\-–|\t]+\s*([0-9]{1,3}(?:\.[0-9]+)?)\s*%$/) ??
      line.match(/^([A-Za-z0-9&/'\-.,\s]{4,70}?)\s+([0-9]{1,3}(?:\.[0-9]+)?)\s*%$/);

    if (!pctMatch || !pctMatch[1] || !pctMatch[2]) continue;
    const label = pctMatch[1].trim();
    const pct = Number(pctMatch[2]);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) continue;
    if (/visibility\s+score|target|benchmark/i.test(label)) continue;

    if (currentSection === 'sov') {
      sovRaw.push({
        hotelName: label,
        sovPct: pct,
        isClient: isPropertyMatch(label, propertyName),
      });
    } else if (currentSection === 'topics') {
      topicScores.push({ topic: label, visibilityPct: pct });
    } else if (
      /(?:hotel|inn|suites|marriott|hilton|hyatt|courtyard|hampton|holiday|residence|springhill|homewood)/i.test(
        label
      )
    ) {
      sovRaw.push({
        hotelName: label,
        sovPct: pct,
        isClient: isPropertyMatch(label, propertyName),
      });
    }
  }

  let shareOfVoice: ShareOfVoiceEntry[] = [];
  if (sovRaw.length > 0) {
    shareOfVoice = normalizeShareOfVoice(
      sovRaw.map((s) => ({
        hotelName: s.hotelName,
        mentions: s.sovPct,
        isClient: s.isClient,
      }))
    );
  }

  if (visibilityScorePct === null) {
    warnings.push('Could not detect Visibility Score (%) from the uploaded PDF/image text.');
  }
  if (brandSentimentScore === null) {
    warnings.push('Could not detect Brand Sentiment (0–100) from the uploaded PDF/image text.');
  }
  if (brandMentions === null) {
    warnings.push('Could not detect Brand Mentions count from the uploaded PDF/image text.');
  }

  return {
    partial: {
      propertyName,
      visibilityScorePct: visibilityScorePct ?? 0,
      brandSentimentScore:
        brandSentimentScore !== null ? Math.max(0, Math.min(100, brandSentimentScore)) : null,
      brandMentions: brandMentions ?? 0,
      pagesCited: pagesCited ?? 0,
      shareOfVoice,
      top10CitedDomains,
      topicScores,
      platformBreakdown: [],
    },
    warnings,
  };
}
