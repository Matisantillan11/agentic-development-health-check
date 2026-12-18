import { perUnit, result } from "../core/result.ts";
import { stepOf, type Check } from "../core/types.ts";
import { unitsOrRoot } from "../project/context.ts";
import type { Repository } from "../repository/repository.ts";
import { basename, isInside } from "../repository/paths.ts";

interface Architecture {
  name: string;
  /** Every group needs at least one matching directory name. */
  groups: string[][];
}

const ARCHITECTURES: readonly Architecture[] = [
  { name: "Hexagonal (ports & adapters)", groups: [["ports"], ["adapters"]] },
  {
    name: "Clean Architecture",
    groups: [
      ["domain", "entities"],
      ["usecases", "use-cases", "use_cases", "application"],
      ["infrastructure", "infra", "interface-adapters"],
    ],
  },
  { name: "Feature-Sliced Design", groups: [["features"], ["entities"], ["shared"]] },
  { name: "Screaming / feature-based", groups: [["features", "modules", "domains"]] },
  { name: "Atomic Design", groups: [["atoms"], ["molecules"], ["organisms"]] },
  { name: "MVC", groups: [["models"], ["views"], ["controllers"]] },
  { name: "Container / Presentational", groups: [["containers"], ["components"]] },
];

/** Architectures whose folder conventions appear under `dir`. */
export function detectArchitecture(repo: Repository, dir = "."): string[] {
  const names = new Set(repo.dirs.filter((d) => isInside(dir, d)).map((d) => basename(d).toLowerCase()));
  return ARCHITECTURES.filter((a) => a.groups.every((group) => group.some((name) => names.has(name)))).map(
    (a) => a.name,
  );
}

const explicitArchitecture: Check = (ctx) =>
  perUnit(
    "architecture",
    "Architecture",
    unitsOrRoot(ctx),
    (unit) => {
      const found = detectArchitecture(ctx.repo, unit.dir);
      return found.length
        ? { status: "pass", detail: found.join(", ") }
        : { status: "warn", detail: "layered by file type; no explicit architecture" };
    },
    {
      weight: 2,
      fix: "Adopt an explicit architecture (feature-based/screaming, hexagonal, FSD) so agents know where new code belongs without guessing.",
    },
  );

const ARCHITECTURE_DOCS = ["agents.md", "claude.md", "foundations.md", "architecture.md"];

const documented: Check = ({ repo }) => {
  const hasAdrs = repo.dirs.some((d) => /(?:^|\/)(?:adrs?|decisions)$/i.test(d));
  const mentioned = repo.files.some(
    (f) => ARCHITECTURE_DOCS.includes(basename(f).toLowerCase()) && /architecture/i.test(repo.read(f)),
  );
  const ok = hasAdrs || mentioned;
  return result(
    "architecture",
    "Architecture documented",
    ok ? "pass" : "fail",
    ok ? "described in docs" : "not described in AGENTS/FOUNDATIONS/ARCHITECTURE.md",
    {
      weight: 2,
      fix: "Describe the architecture (units, layers, folder map, dependency rules) in AGENTS.md or ARCHITECTURE.md. Agents follow written boundaries, not implied ones.",
    },
  );
};

export const architectureStep = stepOf("Detecting architecture", [explicitArchitecture, documented]);
