import { STEPS } from "../checks/index.ts";
import { createProjectContext, type ProjectContext } from "../project/context.ts";
import type { Layout } from "../project/layout.ts";
import { grade, recommendations, score } from "./scoring.ts";
import { SCORED_CATEGORIES, type AuditOptions, type CheckResult, type ScoredCategory, type Step } from "./types.ts";

export type AuditEvent =
  | { type: "start"; step: Step; index: number; total: number }
  | { type: "done"; step: Step; index: number; total: number; results: CheckResult[] };

export interface UnitSummary {
  dir: string;
  name: string | null;
  ecosystem: string;
  language: string;
  orchestrator: boolean;
  frameworks: string[];
  styling: string[];
  packageManager: string | null;
}

export interface AuditReport {
  root: string;
  layout: Layout;
  units: UnitSummary[];
  results: CheckResult[];
  score: number;
  grade: string;
  categories: Record<ScoredCategory, number | null>;
  recommendations: CheckResult[];
}

interface AuditRun {
  options?: Partial<AuditOptions>;
  steps?: readonly Step[];
  onEvent?: (event: AuditEvent) => void;
}

const summarizeUnits = (ctx: ProjectContext): UnitSummary[] =>
  ctx.units.map((u) => ({
    dir: u.dir,
    name: u.name,
    ecosystem: u.ecosystem.id,
    language: u.language,
    orchestrator: u.orchestrator,
    frameworks: [...u.frontend, ...u.backend],
    styling: u.styling,
    packageManager: u.packageManager,
  }));

/** Runs every step against the repository at `root` and scores the results. */
export function audit(root: string, { options = {}, steps = STEPS, onEvent }: AuditRun = {}): AuditReport {
  const ctx = createProjectContext(root);
  const resolved: AuditOptions = { build: false, ...options };
  const results: CheckResult[] = [];

  steps.forEach((step, index) => {
    onEvent?.({ type: "start", step, index, total: steps.length });
    const stepResults = step.run(ctx, resolved);
    results.push(...stepResults);
    onEvent?.({ type: "done", step, index, total: steps.length, results: stepResults });
  });

  const total = score(results) ?? 0;
  const categories = Object.fromEntries(
    SCORED_CATEGORIES.map((c) => [c, score(results.filter((r) => r.category === c))]),
  ) as Record<ScoredCategory, number | null>;

  return {
    root,
    layout: ctx.layout,
    units: summarizeUnits(ctx),
    results,
    score: total,
    grade: grade(total),
    categories,
    recommendations: recommendations(results),
  };
}
