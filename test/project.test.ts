import assert from "node:assert/strict";
import { test } from "node:test";
import { qualityStep } from "../src/checks/quality.ts";
import { agenticStep } from "../src/checks/agentic.ts";
import { stackStep } from "../src/checks/stack.ts";
import { createProjectContext } from "../src/project/context.ts";
import { tomlArray, tomlSections } from "../src/repository/toml.ts";
import { contextOf, DOC, find, fixture, git, multiProject, runStep, unitAt, unitRow } from "./fixture.ts";

test("tomlArray keeps extras inside quoted specs", () => {
  assert.deepEqual(tomlArray('dependencies = [\n "uvicorn[standard]>=0.30", "fastapi"\n]\n', "dependencies"), [
    "uvicorn[standard]>=0.30",
    "fastapi",
  ]);
});

test("tomlSections trims header names and stays linear on hostile lines", () => {
  assert.ok(tomlSections('[ tool.mypy ]\nstrict = true\n[[ "tool.x" ]]\n').has("tool.mypy"));
  const started = performance.now();
  tomlSections(`[${" ".repeat(50_000)}x`);
  assert.ok(performance.now() - started < 1000, "header regex must not backtrack quadratically");
});

test("multi-project repo: units, stacks and orchestrator without a workspace tool", () => {
  const ctx = createProjectContext(multiProject());
  assert.equal(ctx.layout.kind, "multi-project");
  assert.equal(ctx.layout.units, 3);
  assert.equal(unitAt(ctx, ".").orchestrator, true);
  assert.deepEqual(unitAt(ctx, "web").frontend, ["Next.js", "React"]);
  assert.equal(unitAt(ctx, "web").language, "TypeScript");
  assert.equal(unitAt(ctx, "web").packageManager, "pnpm");
  assert.deepEqual(unitAt(ctx, "api").backend, ["FastAPI", "SQLAlchemy"]);
  assert.ok(unitAt(ctx, "api").deps.has("uvicorn"));
  assert.equal(unitAt(ctx, "api").packageManager, "uv");
  assert.deepEqual(unitAt(ctx, "worker").backend, ["Gin"]);
});

test("tooling is resolved per unit, cascading from ancestors and embedded configs", () => {
  const ctx = createProjectContext(multiProject());
  const web = unitAt(ctx, "web").tooling;
  assert.ok(web);
  assert.equal(web.lint, "web/eslint.config.mjs");
  assert.equal(web.format, ".prettierrc");
  assert.equal(web.strict, true);
  const api = unitAt(ctx, "api").tooling;
  assert.ok(api);
  assert.equal(api.lint, "ruff (pyproject)");
  assert.equal(api.typecheck, "mypy (pyproject)");
  assert.equal(api.strict, true);
  assert.equal(api.coverage, "pytest-cov");

  const quality = runStep(qualityStep, ctx);
  for (const label of ["Unit tests", "Linter", "Formatter", "Type checking", "Strict types"]) {
    assert.equal(find(quality, label).status, "pass", label);
  }
  assert.equal(unitRow(find(quality, "Unit tests"), "api").detail, "1 test files · pytest (pyproject)");
});

test("feedback loops come from own scripts, orchestrator scripts, task runners and native toolchains", () => {
  const ctx = createProjectContext(multiProject());
  assert.deepEqual(unitAt(ctx, "web").loops, {
    lint: "web/package.json",
    typecheck: "web/package.json",
    test: "web/package.json",
    format: null,
  });
  assert.equal(unitAt(ctx, "api").loops?.test, "package.json");
  assert.equal(unitAt(ctx, "api").loops?.lint, "Makefile");
  assert.equal(unitAt(ctx, "api").loops?.typecheck, null);
  assert.deepEqual(unitAt(ctx, "worker").loops, {
    lint: "native",
    typecheck: "native",
    test: "native",
    format: "native",
  });
  assert.equal(find(runStep(agenticStep, ctx), "Feedback loops").status, "warn");
});

test("a shared CI command only counts for units that configure that tool", () => {
  const ctx = contextOf({
    ".github/workflows/ci.yml": "steps:\n  - run: cd typed && uv run mypy && uv run pytest\n",
    "typed/pyproject.toml": '[project]\nname = "typed"\n[tool.mypy]\nstrict = true\n',
    "untyped/pyproject.toml": '[project]\nname = "untyped"\ndependencies = ["pytest"]\n',
  });
  assert.equal(unitAt(ctx, "typed").loops?.typecheck, "CI workflows");
  assert.equal(unitAt(ctx, "untyped").loops?.typecheck, null);
  assert.equal(unitAt(ctx, "untyped").loops?.test, "CI workflows");
  assert.equal(unitRow(find(runStep(qualityStep, ctx), "Type checking"), "untyped").status, "fail");
});

test("monorepo detection from workspace config", () => {
  const ctx = contextOf({
    "package.json": { workspaces: ["apps/*"] },
    "turbo.json": "{}",
    "apps/web/package.json": { dependencies: { vue: "3" } },
  });
  assert.equal(ctx.layout.kind, "monorepo");
  assert.deepEqual(ctx.layout.tools, ["npm/yarn workspaces", "Turborepo"]);
  assert.equal(ctx.hasFrontend, true);
});

test("nested repositories and gitignored paths are not part of the project", () => {
  const root = fixture({
    "package.json": { dependencies: { react: "19" } },
    ".gitignore": "scratch/\n",
    "scratch/package.json": { dependencies: { vue: "3" } },
    "worktrees/copy/.git": "gitdir: elsewhere",
    "worktrees/copy/package.json": { dependencies: { svelte: "5" } },
  });
  git(root, "init", "-q");
  const ctx = createProjectContext(root);
  assert.deepEqual(
    ctx.units.map((u) => u.dir),
    ["."],
  );
  assert.equal(ctx.layout.kind, "single");
});

const WEB_CSPROJ = `<Project Sdk="Microsoft.NET.Sdk.Web">
  <ItemGroup>
    <PackageReference Include="Volo.Abp.AspNetCore.Mvc" Version="10.2.0" />
    <PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" Version="10.0.0" />
  </ItemGroup>
</Project>`;

const TEST_CSPROJ = `<Project Sdk="Microsoft.NET.Sdk">
  <ItemGroup>
    <PackageReference Include="xunit" Version="2.9.0" />
    <PackageReference Include="coverlet.collector" Version="6.0.0" />
  </ItemGroup>
</Project>`;

test(".NET solution is one unit that owns its projects, nested solutions and client-asset manifests", () => {
  const ctx = contextOf({
    "App.sln": "Microsoft Visual Studio Solution File",
    "src/App.Web/App.Web.csproj": WEB_CSPROJ,
    "src/App.Web/package.json": { dependencies: { "@abp/aspnetcore.mvc.ui.theme.leptonxlite": "~5.2.0" } },
    "src/App.Web/wwwroot/libs/plugin/package.json": { dependencies: { jquery: "3" } },
    "modules/Billing/Billing.sln": "Microsoft Visual Studio Solution File",
    "modules/Billing/src/Billing.csproj": '<Project Sdk="Microsoft.NET.Sdk"></Project>',
    "test/App.Tests/App.Tests.csproj": TEST_CSPROJ,
    "test/App.Tests/OrderTests.cs": "public class OrderTests {}",
  });
  assert.deepEqual(
    ctx.units.map((u) => `${u.dir} ${u.ecosystem.id}`),
    [". dotnet"],
  );
  const app = unitAt(ctx, ".");
  assert.equal(app.language, "C#");
  assert.deepEqual(app.backend, ["ASP.NET Core", "ABP Framework", "Entity Framework Core"]);
  assert.equal(app.tooling?.test, "dotnet test (native)");
  assert.equal(app.tooling.coverage, "coverlet.collector");
  assert.equal(app.ecosystem.isTestFile(ctx.repo, "test/App.Tests/OrderTests.cs"), true);
  assert.equal(app.ecosystem.isTestFile(ctx.repo, "src/App.Web/Order.cs"), false);
  assert.equal(ctx.layout.kind, "single");
});

test("a package.json with scripts next to a .NET project stays its own unit", () => {
  const ctx = contextOf({
    "App.sln": "",
    "src/App.Web/App.Web.csproj": WEB_CSPROJ,
    "src/App.Web/package.json": { scripts: { build: "vite build" }, dependencies: { react: "19" } },
  });
  const standalone = contextOf({
    "Api/Api.csproj": WEB_CSPROJ,
    "Api/package.json": { dependencies: { "@abp/core": "5" } },
  });
  assert.deepEqual(
    standalone.units.map((u) => `${u.dir} ${u.ecosystem.id}`),
    ["Api dotnet"],
  );
  assert.deepEqual(
    ctx.units.map((u) => `${u.dir} ${u.ecosystem.id}`),
    [". dotnet", "src/App.Web node"],
  );
  assert.equal(ctx.layout.kind, "multi-project");
});

test("a repository without a recognised manifest reports an unknown stack instead of guessing", () => {
  const ctx = contextOf({ "README.md": DOC, "main.zig": "pub fn main() void {}" });
  assert.equal(ctx.layout.kind, "unknown");
  assert.equal(find(runStep(stackStep, ctx), "Repository").detail, "Unknown stack and layout: no manifest recognised");
});
