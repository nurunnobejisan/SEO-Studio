export type SearchIntent = "informational" | "commercial" | "transactional" | "navigational";

export interface KeywordTarget {
  keyword: string;
  url: string;
}

export interface CannibalizationGroup {
  normalizedKeyword: string;
  urls: string[];
}

export function classifyMultilingualIntent(keyword: string): SearchIntent {
  const q = keyword.toLowerCase().trim();

  if (/(buy|price|book|order|discount|কিনুন|দাম|বুকিং|অর্ডার|koto|dam)/i.test(q)) {
    return "transactional";
  }
  if (/(best|top|review|vs|compare|সেরা|রিভিউ|তুলনা|valo)/i.test(q)) {
    return "commercial";
  }
  if (/(login|portal|official|contact|লগইন|অফিশিয়াল|যোগাযোগ)/i.test(q)) {
    return "navigational";
  }
  return "informational";
}

export function detectCannibalization(targets: KeywordTarget[]): CannibalizationGroup[] {
  const byKeyword = new Map<string, Set<string>>();

  for (const item of targets) {
    const key = item.keyword.normalize("NFC").toLowerCase().trim();
    if (!key) continue;
    if (!byKeyword.has(key)) {
      byKeyword.set(key, new Set());
    }
    byKeyword.get(key)!.add(item.url);
  }

  const conflicts: CannibalizationGroup[] = [];
  for (const [normalizedKeyword, urlSet] of byKeyword.entries()) {
    if (urlSet.size > 1) {
      conflicts.push({
        normalizedKeyword,
        urls: Array.from(urlSet),
      });
    }
  }
  return conflicts;
}
