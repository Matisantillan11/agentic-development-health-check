import { SCORED_CATEGORIES, type CheckResult, type Status } from "./types.ts";

const POINTS: Partial<Record<Status, number>> = { pass: 1, warn: 0.5, fail: 0 };

/** Weighted 0-100 score; info and skipped checks do not count. Null when nothing was scored. */
export function score(results: readonly CheckResult[]): number | null {
  let earned = 0;
  let total = 0;
  for (const r of results) {
    const points = POINTS[r.status];
    if (points === undefined) continue;
    earned += points * r.weight;
    total += r.weight;
  }
  return total ? Math.round((earned / total) * 100) : null;
}

export function grade(score: number): string {
  if (score >= 85) return "A · Excellent";
  if (score >= 70) return "B · Good";
  if (score >= 50) return "C · Fair";
  return "D · Needs work";
}

const categoryRank = (r: CheckResult) => (SCORED_CATEGORIES as readonly string[]).indexOf(r.category);
const severityRank = (r: CheckResult) => (r.status === "fail" ? 0 : 1);

/** Failing and warning checks with a fix, agentic first, then by severity and weight. */
export function recommendations(results: readonly CheckResult[]): CheckResult[] {
  return results
    .filter((r) => r.fix && (r.status === "fail" || r.status === "warn"))
    .sort((a, b) => categoryRank(a) - categoryRank(b) || severityRank(a) - severityRank(b) || b.weight - a.weight);
}
