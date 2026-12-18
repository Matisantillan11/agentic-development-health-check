import type { Category, CheckResult, Status, UnitResult } from "./types.ts";

interface ResultOptions {
  weight?: number;
  fix?: string | undefined;
  units?: UnitResult[];
}

export function result(
  category: Category,
  label: string,
  status: Status,
  detail = "",
  { weight = 1, fix, units }: ResultOptions = {},
): CheckResult {
  return { category, label, status, detail, weight, ...(fix ? { fix } : {}), ...(units ? { units } : {}) };
}

/** What a rule concluded for one unit. */
export interface Verdict {
  status: Status;
  detail: string;
}

/** Pass with the evidence when it exists, fail otherwise. */
export const evidenceOf = (evidence: string | null | undefined, missing = "not configured"): Verdict =>
  evidence ? { status: "pass", detail: evidence } : { status: "fail", detail: missing };

interface PerUnitOptions {
  weight: number;
  fix: string;
}

/**
 * Evaluates a rule per unit and aggregates: all pass → pass, all fail → fail, otherwise warn.
 * `evaluate` returns null for units the rule does not apply to.
 */
export function perUnit<U extends { label: string }>(
  category: Category,
  label: string,
  units: readonly U[],
  evaluate: (unit: U) => Verdict | null,
  { weight, fix }: PerUnitOptions,
): CheckResult {
  const rows = units.flatMap((unit) => {
    const verdict = evaluate(unit);
    return verdict ? [{ unit: unit.label, ...verdict }] : [];
  });
  if (!rows.length) return result(category, label, "skip", "not applicable to any unit");

  const passed = rows.filter((r) => r.status === "pass").length;
  const failed = rows.filter((r) => r.status === "fail").length;
  const status: Status = passed === rows.length ? "pass" : failed === rows.length ? "fail" : "warn";
  const affected = rows.filter((r) => r.status !== "pass").map((r) => r.unit);

  return result(category, label, status, `${passed}/${rows.length} units`, {
    weight,
    fix: affected.length ? `${fix} Affected: ${affected.join(", ")}.` : undefined,
    units: rows,
  });
}
