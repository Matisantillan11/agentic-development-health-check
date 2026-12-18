import type { ProjectContext } from "../project/context.ts";

export type Status = "pass" | "warn" | "fail" | "info" | "skip";

export const SCORED_CATEGORIES = ["agentic", "frontend", "quality", "security", "architecture", "performance"] as const;
export type ScoredCategory = (typeof SCORED_CATEGORIES)[number];
export type Category = ScoredCategory | "stack";

/** Outcome of one rule for one project unit. */
export interface UnitResult {
  unit: string;
  status: Status;
  detail: string;
}

/** Outcome of one rule for the whole repository. */
export interface CheckResult {
  category: Category;
  label: string;
  status: Status;
  detail: string;
  /** Relative importance in the health score. */
  weight: number;
  /** Recommendation shown when the check warns or fails. */
  fix?: string;
  units?: UnitResult[];
}

export interface AuditOptions {
  /** Run each unit's build script to measure build time. */
  build: boolean;
}

/** One stage of the audit, printed as a numbered step. */
export interface Step {
  title: string;
  run: (ctx: ProjectContext, options: AuditOptions) => CheckResult[];
}

/** A single rule inside a step; returns null when it does not apply. */
export type Check = (ctx: ProjectContext, options: AuditOptions) => CheckResult | null;

export function stepOf(title: string, checks: readonly Check[]): Step {
  return {
    title,
    run: (ctx, options) => checks.map((check) => check(ctx, options)).filter((r): r is CheckResult => r !== null),
  };
}
