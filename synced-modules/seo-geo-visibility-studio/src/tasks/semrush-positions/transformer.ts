import { RawPositionRow } from './parser';

export interface CleanPositionRecord {
  keyword: string;
  position: number;
  volume: number | null;
  keywordDifficulty: number | null;
  cpc: number | null;
  url: string;
  previousRanking: number | null;
  positionGain: number | null;
  isNew: boolean;
}

export interface KeywordRankBuckets {
  top3: number;
  pos4_10: number;
  pos11_20: number;
  pos21_40: number;
}

export interface Slide2KeywordSummary {
  propertyName: string;
  totalTrackedKeywords: number;
  improvedKeywordsCount: number;
  top10KeywordsCount: number;
  rankBuckets: KeywordRankBuckets;
  topKeywords: Array<{
    keyword: string;
    ranking: number;
    volume: number | null;
    positionGain: number | null;
  }>;
}

export interface PositionsTransformOutput {
  records: CleanPositionRecord[];
  slide2Summary: Slide2KeywordSummary;
}

export function transformPositions(
  propertyName: string,
  rawRows: RawPositionRow[]
): PositionsTransformOutput {
  // Deduplicate by keyword keeping best (lowest) ranking
  const deduped = new Map<string, RawPositionRow>();
  for (const row of rawRows) {
    const key = row.keyword.toLowerCase();
    const existing = deduped.get(key);
    if (!existing || row.ranking < existing.ranking) {
      deduped.set(key, row);
    }
  }

  const records: CleanPositionRecord[] = Array.from(deduped.values()).map((row) => {
    const isNew =
      row.positionType.toLowerCase().includes('new') ||
      (row.previousRanking !== null && row.previousRanking === 0);

    const positionGain =
      row.previousRanking !== null && row.previousRanking > 0
        ? row.previousRanking - row.ranking
        : null;

    return {
      keyword: row.keyword,
      position: row.ranking,
      volume: row.volume,
      keywordDifficulty: row.keywordDifficulty,
      cpc: row.cpc,
      url: row.url,
      previousRanking: row.previousRanking && row.previousRanking > 0 ? row.previousRanking : null,
      positionGain,
      isNew,
    };
  });

  // Sort sheet cleanly: Position ASC, Search Volume DESC, Keyword ASC
  records.sort(
    (a, b) =>
      a.position - b.position ||
      (b.volume ?? 0) - (a.volume ?? 0) ||
      a.keyword.localeCompare(b.keyword)
  );

  const improvedKeywordsCount = records.filter(
    (r) => (r.positionGain !== null && r.positionGain > 0) || r.isNew
  ).length;
  const top10KeywordsCount = records.filter((r) => r.position <= 10).length;

  const rankBuckets: KeywordRankBuckets = {
    top3: records.filter((r) => r.position >= 1 && r.position <= 3).length,
    pos4_10: records.filter((r) => r.position >= 4 && r.position <= 10).length,
    pos11_20: records.filter((r) => r.position >= 11 && r.position <= 20).length,
    pos21_40: records.filter((r) => r.position >= 21 && r.position <= 40).length,
  };

  // Slide 2 contract: Top 8–11 gained keywords (or top-volume rankings if no previous positions)
  const gainedPool = [...records]
    .filter((r) => (r.positionGain !== null && r.positionGain > 0) || r.isNew)
    .sort((a, b) => {
      const gainDiff = (b.positionGain ?? 0) - (a.positionGain ?? 0);
      if (gainDiff !== 0) return gainDiff;
      return (b.volume ?? 0) - (a.volume ?? 0) || a.position - b.position;
    });

  const selectedPool = gainedPool.length >= 8 ? gainedPool : gainedPool.length > 0 ? gainedPool : records;

  const topKeywords = selectedPool.slice(0, 10).map((r) => ({
    keyword: r.keyword,
    ranking: r.position,
    volume: r.volume,
    positionGain: r.positionGain,
  }));

  return {
    records,
    slide2Summary: {
      propertyName,
      totalTrackedKeywords: records.length,
      improvedKeywordsCount,
      top10KeywordsCount,
      rankBuckets,
      topKeywords,
    },
  };
}
