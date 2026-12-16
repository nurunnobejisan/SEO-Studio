import { crawlDomainsBatch, DomainValidatorFn } from './crawler';
import { buildRefDomainsFilename } from './filename';
import { parseSemrushRefDomains } from './parser';
import {
  LastSeenFallbackMode,
  RefDomainsTransformOutput,
  ReportingWindow,
  transformRefDomains,
} from './transformer';
import { writeRefDomainsWorkbook } from './writer';

export interface RunRefDomainsTaskOptions {
  propertyName: string;
  fileBuffer: Buffer;
  originalFilename: string;
  baseline?: {
    startBacklinks?: number | null;
    startRefDomains?: number | null;
    lastSeenFallback?: LastSeenFallbackMode;
    reportingWindow?: ReportingWindow;
  };
  validator?: DomainValidatorFn;
  onProgress?: (completed: number, total: number, domain: string) => void;
}

export interface RunRefDomainsTaskResult {
  outputFilename: string;
  xlsxBuffer: Buffer;
  summary: RefDomainsTransformOutput['slide3Summary'];
  warnings: string[];
}

export async function runSemrushRefDomainsTask(
  options: RunRefDomainsTaskOptions
): Promise<RunRefDomainsTaskResult> {
  if (!options.propertyName?.trim()) {
    throw new Error('Please select a property in the sidebar before uploading a Referring Domains file.');
  }

  const outputFilename = buildRefDomainsFilename(options.propertyName);
  const { rows, warnings } = parseSemrushRefDomains(options.fileBuffer, options.originalFilename);

  const candidateRows = rows.filter(
    (r) => r.ascore !== null && r.ascore > 6 && !r.status.toLowerCase().includes('lost')
  );
  const candidateDomains = candidateRows.map((r) => r.domain);
  const domainScores = new Map<string, number>();
  for (const r of candidateRows) {
    if (r.ascore !== null) {
      const prev = domainScores.get(r.domain);
      if (prev === undefined || r.ascore > prev) {
        domainScores.set(r.domain, r.ascore);
      }
    }
  }

  const crawlMap = await crawlDomainsBatch(
    candidateDomains,
    options.validator,
    16,
    options.onProgress,
    domainScores
  );
  const transformed = transformRefDomains(
    options.propertyName.trim(),
    rows,
    crawlMap,
    options.baseline
  );

  const hasExplicitLost = rows.some(
    (r) => r.status.toLowerCase().includes('lost') || Boolean(r.lostDate)
  );
  if (!hasExplicitLost && transformed.lostDomains.length > 0) {
    warnings.push(
      `No explicit "Lost" rows found; populated ${transformed.lostDomains.length} Lost Referring Domains from the "Last seen" column.`
    );
  }

  if (transformed.botBlockedReviewDomains.length > 0) {
    warnings.push(
      `${transformed.botBlockedReviewDomains.length} high-authority domain(s) returned HTTP 403/429 bot protection and were placed in the "Bot-Blocked Review" Excel tab.`
    );
  }

  const xlsxBuffer = await writeRefDomainsWorkbook(transformed);

  return {
    outputFilename,
    xlsxBuffer,
    summary: transformed.slide3Summary,
    warnings,
  };
}
