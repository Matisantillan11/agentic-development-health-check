import { result } from "../core/result.ts";
import type { CheckResult, Step } from "../core/types.ts";
import type { ProjectContext } from "../project/context.ts";
import type { Unit } from "../project/units.ts";

function describeLayout({ layout }: ProjectContext): string {
  if (layout.kind === "monorepo") return `Monorepo (${layout.tools.join(", ")}) with ${layout.units} project units`;
  if (layout.kind === "multi-project")
    return `Multi-project repository with ${layout.units} units and no workspace tool`;
  return "Single project";
}

function describeUnit(unit: Unit): string {
  return [
    unit.language,
    [...unit.frontend, ...unit.backend].join(", "),
    unit.styling.join(", "),
    unit.packageManager,
    unit.orchestrator && "orchestrates other units",
    !unit.ecosystem.tooling && "tooling checks not supported yet",
  ]
    .filter(Boolean)
    .join(" · ");
}

export const stackStep: Step = {
  title: "Detecting stack and repository layout",
  run(ctx): CheckResult[] {
    const results = [result("stack", "Repository", "info", describeLayout(ctx))];
    for (const unit of ctx.units) results.push(result("stack", unit.label, "info", describeUnit(unit)));
    if (!ctx.units.length) {
      results.push(
        result("stack", "Project units", "info", "no manifest found (package.json, pyproject.toml, go.mod, ...)"),
      );
    }
    return results;
  },
};
