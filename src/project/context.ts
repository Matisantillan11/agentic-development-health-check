import { openRepository, type Repository } from "../repository/repository.ts";
import { detectLayout, type Layout } from "./layout.ts";
import { discoverUnits, type Unit } from "./units.ts";

/** Everything a check needs: the repository plus the project units found in it. */
export interface ProjectContext {
  repo: Repository;
  units: readonly Unit[];
  /** Units that hold code (orchestrators excluded). */
  codeUnits: readonly Unit[];
  /** Code units whose ecosystem has tooling support. */
  supportedUnits: readonly Unit[];
  layout: Layout;
  /** Union of every unit's dependencies. */
  deps: ReadonlySet<string>;
  hasFrontend: boolean;
}

export function createProjectContext(root: string): ProjectContext {
  const repo = openRepository(root);
  const units = discoverUnits(repo);
  const codeUnits = units.filter((u) => !u.orchestrator);
  return {
    repo,
    units,
    codeUnits,
    supportedUnits: codeUnits.filter((u) => u.tooling),
    layout: detectLayout(repo, units),
    deps: new Set(units.flatMap((u) => [...u.deps])),
    hasFrontend: units.some((u) => u.frontend.length > 0),
  };
}

/** Units to evaluate repo-wide rules against; a repo without manifests is treated as one root unit. */
export const unitsOrRoot = (ctx: ProjectContext): readonly { dir: string; label: string }[] =>
  ctx.codeUnits.length ? ctx.codeUnits : [{ dir: ".", label: "(root)" }];

export const depsPresent = (ctx: ProjectContext, names: readonly string[]): string[] =>
  names.filter((name) => ctx.deps.has(name));
