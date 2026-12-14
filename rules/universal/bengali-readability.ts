import { makeIssue } from "../issues.ts";
import type { AuditIssue, AuditRule } from "../types.ts";

export interface BengaliReadabilityMetrics {
  wordCount: number;
  sentenceCount: number;
  avgWordsPerSentence: number;
  avgCharsPerWord: number;
  conjunctDensity: number;
  score: number;
}

export function isBengaliContent(text: string, lang?: string | null): boolean {
  if (lang && lang.toLowerCase().startsWith("bn")) return true;
  const bnChars = (text.match(/[\u0980-\u09FF]/g) ?? []).length;
  return bnChars >= 20 && bnChars / Math.max(text.length, 1) > 0.2;
}

export function analyzeBengaliReadability(text: string): BengaliReadabilityMetrics {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => /[\u0980-\u09FF]/.test(w));
  const wordCount = words.length;
  const sentences = text
    .split(/[।!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentenceCount = Math.max(sentences.length, 1);

  const avgWordsPerSentence = wordCount / sentenceCount;
  const totalChars = words.reduce((sum, w) => sum + w.length, 0);
  const avgCharsPerWord = wordCount > 0 ? totalChars / wordCount : 0;

  // Juktakkhor (conjuncts) contain Bengali virama/hasant (\u09CD)
  const conjunctCount = (text.match(/\u09CD/g) ?? []).length;
  const conjunctDensity = wordCount > 0 ? conjunctCount / wordCount : 0;

  // Calibrated 0-100 readability score (higher = easier to read)
  const rawScore =
    100 -
    Math.max(0, avgWordsPerSentence - 14) * 2.2 -
    Math.max(0, avgCharsPerWord - 5.5) * 8 -
    conjunctDensity * 25;

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    wordCount,
    sentenceCount,
    avgWordsPerSentence: Math.round(avgWordsPerSentence * 10) / 10,
    avgCharsPerWord: Math.round(avgCharsPerWord * 10) / 10,
    conjunctDensity: Math.round(conjunctDensity * 100) / 100,
    score,
  };
}

export const bengaliReadabilityRule: AuditRule = {
  id: "universal/content/bengali-readability",
  pillar: "content",
  description: "Evaluates Bengali (bn) readability using dari sentences and juktakkhor density.",
  evaluate({ snapshot }): AuditIssue[] {
    const text = snapshot.textContent ?? "";
    if (!isBengaliContent(text, snapshot.language)) {
      return [];
    }
    const metrics = analyzeBengaliReadability(text);
    if (metrics.wordCount < 30 || metrics.score >= 45) {
      return [];
    }
    return [
      makeIssue({
        issueId: "iss_readability_low_bn",
        category: "content",
        severity: "medium",
        cmsTargetField: "body_content",
        currentValue: `score=${metrics.score}, avgWords/sent=${metrics.avgWordsPerSentence}, conjunctDensity=${metrics.conjunctDensity}`,
        selector: "body",
        recommendedAction:
          "Shorten long Bengali sentences (aim for <= 16 words per dari sentence) and simplify dense conjuncts.",
        provenance: "measured",
      }),
    ];
  },
};
