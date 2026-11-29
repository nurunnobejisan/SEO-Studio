/**
 * Whole-word prefix filter for the command palette. Unlike cmdk's default
 * subsequence matching, "Curtis" no longer matches "System Architecture".
 */
export function commandFilter(value: string, search: string): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const lower = value.toLowerCase();
  if (lower.includes(q)) return 1;
  const words = lower.split(/[\s/–-]+/);
  return q.split(/\s+/).every((term) => words.some((word) => word.startsWith(term))) ? 0.8 : 0;
}
