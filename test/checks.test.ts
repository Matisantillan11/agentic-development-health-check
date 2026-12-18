import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { agenticStep } from "../src/checks/agentic.ts";
import { detectArchitecture } from "../src/checks/architecture.ts";
import { measureAssets } from "../src/checks/assets.ts";
import { readCoverage } from "../src/checks/coverage.ts";
import { frontendStep } from "../src/checks/frontend.ts";
import { securityStep } from "../src/checks/security.ts";
import { createProjectContext } from "../src/project/context.ts";
import { contextOf, DOC, find, fixture, git, multiProject, runStep } from "./fixture.ts";

test("agentic docs: missing, stub, CLAUDE.md fallback and frontend-only docs", () => {
  const backend = runStep(
    agenticStep,
    contextOf({ "README.md": "# x", "CLAUDE.md": DOC, "package.json": { dependencies: { express: "5" } } }),
  );
  assert.equal(find(backend, "README.md").status, "warn");
  assert.equal(find(backend, "CONTRIBUTION.md").status, "fail");
  assert.equal(find(backend, "AGENTS.md").status, "warn");
  assert.equal(
    backend.find((r) => r.label === "FOUNDATIONS.md"),
    undefined,
  );

  const frontend = runStep(
    agenticStep,
    contextOf({
      "README.md": DOC,
      "CONTRIBUTING.md": DOC,
      "AGENTS.md": DOC,
      "web/DESIGN.md": DOC,
      "package.json": {
        dependencies: { react: "19" },
        scripts: { lint: "eslint", test: "vitest", "check:types": "tsc", format: "prettier -w ." },
      },
    }),
  );
  assert.equal(find(frontend, "CONTRIBUTION.md").status, "pass");
  assert.equal(find(frontend, "AGENTS.md").status, "pass");
  assert.equal(find(frontend, "DESIGN.md").status, "pass");
  assert.equal(find(frontend, "FOUNDATIONS.md").status, "fail");
  assert.equal(find(frontend, "Feedback loops").status, "pass");
});

test("color tokens: palette classes vs semantic tokens, ignoring comments", () => {
  const tokensCss = ":root{--color-primary:#000;--color-muted:#666;--radius:4px;--space-1:4px;--space-2:8px;}";
  const react = { "package.json": { dependencies: { react: "19" } } };
  const colorTokens = (files: Record<string, string>) =>
    find(runStep(frontendStep, contextOf({ ...react, ...files })), "Color tokens");

  const palette = colorTokens({ "src/Button.tsx": '<button className="bg-blue-500 text-gray-50 border-[#ff0000]" />' });
  assert.equal(palette.status, "fail");
  assert.match(palette.detail, /3 palette usages/);

  assert.equal(
    colorTokens({ "app/globals.css": tokensCss, "src/B.tsx": '<b className="bg-primary color-300" />' }).status,
    "pass",
  );
  assert.equal(
    colorTokens({
      "app/globals.css": `/* avoid bg-gray-900 */\n${tokensCss}`,
      "src/a.tsx": '// no text-red-500 here\nconst url = "https://x.dev"; <a className="bg-primary" />',
    }).status,
    "pass",
  );
  assert.equal(
    colorTokens({ "app/globals.css": tokensCss, "src/Card.tsx": '<div className="text-slate-700" />' }).status,
    "warn",
  );
});

test("frontend: design system, storybook in a sub-project, chromatic and a11y", () => {
  const results = runStep(
    frontendStep,
    contextOf({
      "web/package.json": {
        dependencies: { react: "19" },
        devDependencies: {
          storybook: "10",
          chromatic: "18",
          "@storybook/addon-a11y": "10",
          "eslint-config-next": "16",
        },
      },
      "web/.storybook/main.ts": "",
      "web/components/ui/button.tsx": "",
      "web/components/ui/button.stories.tsx": "",
    }),
  );
  for (const label of ["Design system", "Storybook", "Chromatic", "Accessibility rules"]) {
    assert.equal(find(results, label).status, "pass", label);
  }

  const skipped = runStep(frontendStep, contextOf({ "package.json": { dependencies: { express: "5" } } }));
  assert.deepEqual(
    skipped.map((r) => r.status),
    ["skip"],
  );
});

test("architecture detection is scoped per unit", () => {
  const { repo } = contextOf({
    "api/pyproject.toml": "[project]\n",
    "api/src/domain/a.py": "",
    "api/src/ports/b.py": "",
    "api/src/adapters/c.py": "",
    "web/package.json": {},
    "web/src/features/a.ts": "",
    "web/src/entities/b.ts": "",
    "web/src/shared/c.ts": "",
  });
  assert.deepEqual(detectArchitecture(repo, "api"), ["Hexagonal (ports & adapters)"]);
  assert.deepEqual(detectArchitecture(repo, "web"), ["Feature-Sliced Design", "Screaming / feature-based"]);
  assert.deepEqual(detectArchitecture(contextOf({ "src/components/a.ts": "", "src/hooks/b.ts": "" }).repo), []);
});

test("coverage reports: istanbul, lcov, cobertura and go profiles", () => {
  const { repo } = contextOf({
    "coverage/coverage-summary.json": { total: { lines: { pct: 87.5 } } },
    "a/coverage/lcov.info": "LF:10\nLH:5\nLF:10\nLH:10\n",
    "b/coverage.xml": '<?xml version="1.0"?>\n<coverage line-rate="0.613" branch-rate="0">',
    "c/coverage.out": "mode: set\nx.go:1.1,2.2 3 1\nx.go:3.1,4.2 1 0\n",
  });
  assert.deepEqual(readCoverage(repo, "."), { pct: 87.5, source: "coverage/coverage-summary.json" });
  assert.deepEqual(readCoverage(repo, "a"), { pct: 75, source: "a/coverage/lcov.info" });
  assert.deepEqual(readCoverage(repo, "b"), { pct: 61.3, source: "b/coverage.xml" });
  assert.deepEqual(readCoverage(repo, "c"), { pct: 75, source: "c/coverage.out" });
  assert.equal(readCoverage(repo, "missing"), null);
});

test("security: tracked .env fails, nested .gitignore and per-unit lockfiles count", () => {
  const root = fixture({ ".env": "SECRET=1", ".env.example": "SECRET=", ".gitignore": "node_modules\n" });
  git(root, "init", "-q");
  git(root, "add", "-A");
  const results = runStep(securityStep, createProjectContext(root));
  assert.equal(find(results, "No committed secrets").status, "fail");
  assert.match(find(results, "No committed secrets").detail, /tracked: \.env$/);
  assert.equal(find(results, ".env ignored").status, "fail");

  const multi = runStep(securityStep, createProjectContext(multiProject()));
  assert.equal(find(multi, "Lockfile").status, "pass");
  assert.equal(find(multi, "Security rules").detail, "ruff S rules");

  const nested = runStep(
    securityStep,
    contextOf({ "web/package.json": { dependencies: { react: "19" } }, "web/.gitignore": ".env*\n!.env.example\n" }),
  );
  assert.equal(find(nested, ".env ignored").status, "pass");
});

test("largest chunk ignores web workers", () => {
  const root = fixture({ "static/app.js": "a".repeat(10), "static/pdf.worker.min.mjs": "x".repeat(5000) });
  const stats = measureAssets(path.join(root, "static"));
  assert.equal(path.basename(stats.largest.file ?? ""), "app.js");
  assert.equal(stats.files, 2);
});
