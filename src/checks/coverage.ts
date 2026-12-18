import type { Repository } from "../repository/repository.ts";
import { join } from "../repository/paths.ts";

export interface CoverageReport {
  /** Line coverage percentage, one decimal. */
  pct: number;
  source: string;
}

type Parser = (text: string) => number | null;

const round = (ratio: number) => Math.round(ratio * 1000) / 10;

/** Istanbul json-summary (Vitest, Jest, c8, nyc). */
const istanbulSummary: Parser = (text) => {
  try {
    const pct = (JSON.parse(text) as { total?: { lines?: { pct?: unknown } } }).total?.lines?.pct;
    return typeof pct === "number" ? pct : null;
  } catch {
    return null;
  }
};

/** LCOV: sums LF (lines found) and LH (lines hit) across files. */
const lcov: Parser = (text) => {
  const sum = (key: string) =>
    [...text.matchAll(new RegExp(`^${key}:(\\d+)$`, "gm"))].reduce((s, m) => s + Number(m[1]), 0);
  const found = sum("LF");
  return found ? round(sum("LH") / found) : null;
};

/** Cobertura XML (coverage.py, PHPUnit, many CI tools). */
const cobertura: Parser = (text) => {
  const rate = /<coverage[^>]*\bline-rate="([\d.]+)"/.exec(text)?.[1];
  return rate ? round(Number(rate)) : null;
};

/** Go cover profile: "file:range statements count" per block. */
const goProfile: Parser = (text) => {
  if (!text.startsWith("mode:")) return null;
  let total = 0;
  let covered = 0;
  for (const line of text.split("\n").slice(1)) {
    const [, statements, count] = / (\d+) (\d+)$/.exec(line) ?? [];
    if (!statements) continue;
    total += Number(statements);
    if (Number(count) > 0) covered += Number(statements);
  }
  return total ? round(covered / total) : null;
};

// Ordered by preference; the first readable report wins.
const REPORTS: [file: string, parse: Parser][] = [
  ["coverage/coverage-summary.json", istanbulSummary],
  ["coverage/lcov.info", lcov],
  ["lcov.info", lcov],
  ["coverage.xml", cobertura],
  ["coverage/cobertura-coverage.xml", cobertura],
  ["coverage/coverage.xml", cobertura],
  ["coverage.out", goProfile],
  ["cover.out", goProfile],
  ["coverage.txt", goProfile],
];

/** Reads coverage reports from disk directly: they are usually gitignored, so not in `repo.files`. */
export function readCoverage(repo: Repository, dir: string): CoverageReport | null {
  for (const [file, parse] of REPORTS) {
    const source = join(dir, file);
    const pct = parse(repo.read(source));
    if (pct !== null) return { pct, source };
  }
  return null;
}
