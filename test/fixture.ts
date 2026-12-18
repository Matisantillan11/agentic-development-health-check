import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import type { CheckResult, Step, UnitResult } from "../src/core/types.ts";
import { createProjectContext, type ProjectContext } from "../src/project/context.ts";
import type { Unit } from "../src/project/units.ts";

const roots: string[] = [];
after(() => {
  roots.forEach((root) => {
    fs.rmSync(root, { recursive: true, force: true });
  });
});

type FileContent = string | Record<string, unknown>;

/** Creates a throwaway repository with the given files (objects are written as JSON). */
export function fixture(files: Record<string, FileContent>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "agentic-development-health-check-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

export const git = (root: string, ...args: string[]) => spawnSync("git", args, { cwd: root });

export const contextOf = (files: Record<string, FileContent>): ProjectContext => createProjectContext(fixture(files));

export const runStep = (step: Step, ctx: ProjectContext): CheckResult[] => step.run(ctx, { build: false });

export function find(results: readonly CheckResult[], label: string): CheckResult {
  const found = results.find((r) => r.label === label);
  if (!found) throw new Error(`No result labelled "${label}"`);
  return found;
}

export function unitRow(result: CheckResult, unit: string): UnitResult {
  const found = result.units?.find((u) => u.unit === unit);
  if (!found) throw new Error(`No unit "${unit}" in "${result.label}"`);
  return found;
}

export function unitAt(ctx: ProjectContext, dir: string): Unit {
  const found = ctx.units.find((u) => u.dir === dir);
  if (!found) throw new Error(`No unit at "${dir}"`);
  return found;
}

export const DOC = "# Title\n\none\ntwo\nthree\nfour\n";

const PYPROJECT = `[project]
name = "api"
dependencies = [
  "fastapi>=0.110",
  "uvicorn[standard]>=0.30",
  "sqlalchemy>=2",
]

[dependency-groups]
dev = ["pytest>=8", "ruff>=0.7", "mypy>=1.13", "pytest-cov>=5"]

[tool.ruff.lint]
select = ["E", "S"]

[tool.mypy]
strict = true

[tool.pytest.ini_options]
testpaths = ["tests"]
`;

/** Root orchestrator + Next.js web + Python API + Go worker, without a workspace tool. */
export const multiProject = () =>
  fixture({
    "package.json": {
      name: "platform",
      scripts: { "api:test": "cd api && uv run pytest", "web:test": "cd web && pnpm test" },
    },
    ".prettierrc": "{}",
    "tsconfig.base.json": '{ "compilerOptions": { "strict": true } }',
    Makefile: "lint-api:\n\tcd api && uv run ruff check .\n",
    "web/package.json": {
      dependencies: { next: "16", react: "19" },
      devDependencies: { typescript: "5", vitest: "5", eslint: "9" },
      scripts: { lint: "eslint", test: "vitest run", "check:types": "tsc --noEmit" },
    },
    "web/pnpm-lock.yaml": "",
    "web/eslint.config.mjs": "",
    "web/tsconfig.json": '{ "extends": "../tsconfig.base.json" }',
    "web/src/app.spec.tsx": "",
    "api/pyproject.toml": PYPROJECT,
    "api/uv.lock": "",
    "api/tests/test_health.py": "",
    "worker/go.mod": "module example.com/worker\n\ngo 1.22\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n)\n",
    "worker/go.sum": "",
    "worker/main_test.go": "",
  });
