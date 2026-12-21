import { evidenceOf, perUnit, result, type Verdict } from "../core/result.ts";
import { stepOf, type Check } from "../core/types.ts";
import type { Capability, Tooling } from "../ecosystems/types.ts";
import type { ProjectContext } from "../project/context.ts";
import type { Unit } from "../project/units.ts";
import { isInside } from "../repository/paths.ts";
import { readCoverage } from "./coverage.ts";

/** Test files per unit; each file belongs to the deepest unit that contains it and recognises it. */
export function countTests({ repo, codeUnits }: ProjectContext): Map<Unit, number> {
  const deepestFirst = [...codeUnits].sort((a, b) => b.dir.length - a.dir.length);
  const counts = new Map<Unit, number>();
  for (const file of repo.files) {
    const owner = deepestFirst.find((u) => isInside(u.dir, file) && u.ecosystem.isTestFile(repo, file));
    if (owner) counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  return counts;
}

const unitTests: Check = (ctx) => {
  const counts = countTests(ctx);
  return perUnit(
    "quality",
    "Unit tests",
    ctx.supportedUnits,
    (unit) => {
      const count = counts.get(unit) ?? 0;
      const runner = unit.tooling?.test;
      return { status: count ? "pass" : "fail", detail: `${count} test files${runner ? ` · ${runner}` : ""}` };
    },
    {
      weight: 3,
      fix: "Add unit tests next to the code they cover. Tests are the guardrail that lets agents refactor without breaking behavior.",
    },
  );
};

const COVERAGE_TARGET = 80;
const COVERAGE_FLOOR = 50;

const coverage: Check = ({ repo, supportedUnits }) =>
  perUnit(
    "quality",
    "Coverage",
    supportedUnits,
    (unit): Verdict => {
      const report = readCoverage(repo, unit.dir);
      if (report) {
        const status = report.pct >= COVERAGE_TARGET ? "pass" : report.pct >= COVERAGE_FLOOR ? "warn" : "fail";
        return { status, detail: `${report.pct}% lines (${report.source})` };
      }
      const tool = unit.tooling?.coverage;
      return tool
        ? { status: "warn", detail: `no report found (tool: ${tool}); run tests with coverage first` }
        : { status: "fail", detail: "no coverage tool" };
    },
    {
      weight: 3,
      fix: "Run tests with coverage (json-summary, lcov or cobertura reporter), keep the report in CI and set a threshold (80%+). Agents can then see which code is unprotected.",
    },
  );

/** Pass/fail per unit on whether a tool is configured. */
const toolCheck =
  (
    label: string,
    key: keyof Tooling & Capability,
    weight: number,
    fix: string,
    applies: (u: Unit) => boolean = () => true,
  ): Check =>
  ({ supportedUnits }) =>
    perUnit("quality", label, supportedUnits, (unit) => (applies(unit) ? evidenceOf(unit.tooling?.[key]) : null), {
      weight,
      fix,
    });

const linter = toolCheck(
  "Linter",
  "lint",
  2,
  "Configure a linter (ESLint/Biome, Ruff, golangci-lint, RuboCop...) so agents get immediate, deterministic feedback.",
);

const formatter = toolCheck(
  "Formatter",
  "format",
  1,
  "Configure a formatter (Prettier/Biome, Ruff/Black, gofmt...) so agent diffs stay small and style debates disappear.",
);

const typeChecking = toolCheck(
  "Type checking",
  "typecheck",
  2,
  "Add static type checking (TypeScript, mypy/pyright, PHPStan). Types are the cheapest contract an agent can check.",
  (unit) => unit.ecosystem.tooling?.requiresTypecheck ?? false,
);

const strictTypes: Check = ({ supportedUnits }) =>
  perUnit(
    "quality",
    "Strict types",
    supportedUnits,
    (unit): Verdict | null => {
      const strict = unit.tooling?.strict;
      if (strict === null || strict === undefined) return null;
      return strict
        ? { status: "pass", detail: "strict" }
        : { status: "warn", detail: "type checker not in strict mode" };
    },
    {
      weight: 1,
      fix: 'Turn on strict mode (tsconfig "strict": true, mypy strict = true, pyright strict, C# <Nullable>enable</Nullable>) so type errors block instead of slipping through.',
    },
  );

const ciPipeline: Check = ({ repo }) =>
  result(
    "quality",
    "CI pipeline",
    repo.ciConfig ? "pass" : "fail",
    repo.ciConfig ? "workflows found" : "no CI workflows",
    {
      weight: 2,
      fix: "Run lint, typecheck and tests in CI on every PR so agent-made changes are validated automatically.",
    },
  );

export const qualityStep = stepOf("Checking tests and code quality", [
  unitTests,
  coverage,
  linter,
  formatter,
  typeChecking,
  strictTypes,
  ciPipeline,
]);
