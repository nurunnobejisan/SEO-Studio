/**
 * Deterministic Banglish (bn-Latn) <-> Unicode Bengali (bn) normalizer.
 * Zero external APIs. Used for cross-script keyword cannibalization and hreflang pair checks.
 */

const LEXICON_BN_LATN_TO_BN: Record<string, string> = {
  dhaka: "ঢাকা",
  chittagong: "চট্টগ্রাম",
  chattogram: "চট্টগ্রাম",
  sylhet: "সিলেট",
  coxsbazar: "কক্সবাজার",
  "cox-bazar": "কক্সবাজার",
  sundarban: "সুন্দরবন",
  rajshahi: "রাজশাহী",
  khulna: "খুলনা",
  barisal: "বরিশাল",
  hotel: "হোটেল",
  resort: "রিসোর্ট",
  booking: "বুকিং",
  room: "রুম",
  bhalo: "ভালো",
  valo: "ভালো",
  khabar: "খাবার",
  dam: "দাম",
  taka: "টাকা",
  bari: "বাড়ি",
  bangla: "বাংলা",
  bangladesh: "বাংলাদেশ",
  shikkha: "শিক্ষা",
  swasthya: "স্বাস্থ্য",
  offer: "অফার",
  discount: "ডিসকাউন্ট",
  travel: "ভ্রমণ",
  tour: "ট্যুর",
};

const LEXICON_BN_TO_BN_LATN: Record<string, string> = Object.entries(LEXICON_BN_LATN_TO_BN).reduce(
  (acc, [latn, bn]) => {
    if (!acc[bn]) acc[bn] = latn;
    return acc;
  },
  {} as Record<string, string>
);

export function normalizeBanglishToBengali(input: string): string {
  const tokens = input
    .toLowerCase()
    .trim()
    .split(/[\s/_]+/)
    .filter(Boolean);
  return tokens.map((t) => LEXICON_BN_LATN_TO_BN[t] ?? t).join(" ");
}

export function normalizeBengaliToBanglish(input: string): string {
  const tokens = input
    .trim()
    .split(/[\s/_]+/)
    .filter(Boolean);
  return tokens.map((t) => LEXICON_BN_TO_BN_LATN[t] ?? t).join(" ");
}

export function detectCrossScriptCannibalization(
  bnKeywords: string[],
  bnLatnKeywords: string[]
): Array<{ bn: string; bnLatn: string; canonicalBn: string }> {
  const bnSet = new Set(bnKeywords.map((k) => k.trim()));
  const collisions: Array<{ bn: string; bnLatn: string; canonicalBn: string }> = [];

  for (const latn of bnLatnKeywords) {
    const canonicalBn = normalizeBanglishToBengali(latn);
    if (bnSet.has(canonicalBn)) {
      collisions.push({ bn: canonicalBn, bnLatn: latn, canonicalBn });
    }
  }
  return collisions;
}
