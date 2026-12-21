# agentic-development-health-check

Deterministic, zero-dependency CLI that audits a project's health and recommends how to make it **agentic-development first**. Same input, same report: no network calls and no LLMs.

## Install

### From GitHub Releases (no token needed)

Requires Node >= 20.10. Each release ships a prebuilt package, so nothing is compiled on your machine and no token or registry account is needed (the repository must be public).

Install the command once:

```bash
npm install -g https://github.com/Matisantillan11/agentic-development-health-check/releases/latest/download/agentic-development-health-check.tgz
```

Then run it from any folder (see [Usage](#usage)):

```bash
agentic-development-health-check
```

To update, run the same install command again: `latest` always points to the newest release. To pin a version, use its tag (see [Releases](https://github.com/Matisantillan11/agentic-development-health-check/releases)):

```bash
npm install -g https://github.com/Matisantillan11/agentic-development-health-check/releases/download/vX.Y.Z/agentic-development-health-check.tgz
```

To uninstall, use the package name (not the URL):

```bash
npm uninstall -g @matisantillan11/agentic-development-health-check
```

### From GitHub Packages

GitHub Packages requires authentication even to install. One-time setup:

1. Create a GitHub personal access token (classic) with the `read:packages` scope.
2. Add the registry and token to `~/.npmrc`:

   ```ini
   @matisantillan11:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=YOUR_TOKEN
   ```

3. Install the command globally:

   ```bash
   npm install -g @matisantillan11/agentic-development-health-check
   ```

Or run it without installing: `npx @matisantillan11/agentic-development-health-check`.

## Usage

```bash
agentic-development-health-check [path]            # audit a project (defaults to the current directory)
agentic-development-health-check [path] --build    # also run each unit's build to measure build time and bundle size
agentic-development-health-check [path] --json     # machine-readable report
agentic-development-health-check --version
agentic-development-health-check --help
```

## How it reads a repository

- **Files**: inside a git repo, the project is exactly what git sees (`git ls-files --cached --others --exclude-standard`), so every `.gitignore` is respected. Directories with their own `.git` (nested repos, submodules, worktrees) are skipped.
- **Project units**: every directory with a manifest (`package.json`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, `Gemfile`, `composer.json`, `*.sln`, `*.csproj`, ...) is a unit with its own ecosystem, dependencies, frameworks and tooling. A `package.json` without dependencies is an _orchestrator_: its scripts count, but it is not audited as code. A .NET solution owns every project beneath it, and a `package.json` without scripts inside another stack's unit (client libraries, `wwwroot/`) is not a unit. Without any recognised manifest, stack and layout are reported as _Unknown_ rather than guessed.
- **Layout**: monorepo when a workspace tool exists (pnpm/npm/yarn/uv/Cargo/Go workspaces, Turborepo, Nx, Lerna, Rush); multi-project when there are 2+ code units without one; otherwise single.
- **Config cascade**: tool configs are looked up in the unit and its ancestors, including embedded configs (`[tool.ruff]`, `"prettier"` in package.json).
- **Feedback loops**: commands declared in the unit's scripts always count. Shared sources (CI, Makefile/justfile/Taskfile, lefthook/pre-commit/husky, parent scripts) count only when the unit has that tool configured. Go, Rust and .NET have native loops.
- **Per-unit checks** aggregate as: all units pass ✅, some ⚠️, none ❌, with the result of each unit listed.
- **Ecosystems** with tooling checks: Node, Python, Go, Rust, Ruby, PHP (Laravel, Lumen, Symfony, Livewire; Larastan/PHPStan, Pint, `artisan test`), .NET. JVM, Dart and Swift are detected but not evaluated yet.

## What it checks

| Step         | Checks                                                                                                                                             |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack        | units with language, frameworks, styling and package manager; repository layout                                                                    |
| Agentic docs | `README.md`, `CONTRIBUTION.md`, `AGENTS.md`, plus `FOUNDATIONS.md` and `DESIGN.md` for frontends; feedback loops per unit, PR template, MCP config |
| Frontend     | design-system module, color tokens vs palette classes (`bg-blue-500`, `text-[#fff]`), Storybook + story count, Chromatic, accessibility rules      |
| Quality      | per unit: tests, coverage (istanbul, lcov, cobertura, go profiles), linter, formatter, type checking, strict mode; CI                              |
| Security     | `SECURITY.md`, tracked `.env`/key files, `.gitignore` per unit, lockfile per unit, Dependabot/Renovate, security lint or CI scan                   |
| Architecture | Hexagonal, Clean, Feature-Sliced, screaming/feature-based, Atomic, MVC, container/presentational per unit; whether it is documented                |
| Performance  | largest render-blocking JS/CSS chunk (gzip) per frontend unit, build time per unit (`--build`), performance budget (Lighthouse CI / size-limit)    |

## Scoring

Each check is `pass` (1), `warn` (0.5) or `fail` (0), weighted by importance. Info and skipped checks don't count. Grades: A >= 85, B >= 70, C >= 50, D below that. Recommendations are sorted agentic-first, then by severity and weight.

## Development

Development runs TypeScript directly, which needs Node >= 22.18 (the published build supports Node >= 20.10).

```bash
npm install
npm run dev -- ../some-project   # run the CLI from source
npm test                         # node:test, runs .ts files directly
npm run check:types              # tsc, strict
npm run check:format             # prettier
npm run build                    # compile to dist/
```

See [AGENTS.md](AGENTS.md) for the architecture and conventions.

## Publishing

Publishing happens in CI (`.github/workflows/publish.yml`) when a GitHub release is published:

1. Bump `version` in `package.json` (`npm version patch|minor|major`).
2. Push and create a release whose tag matches the version (e.g. `v0.2.0`).

The workflow checks the tag, then `npm publish` runs typecheck, tests and build through `prepublishOnly`.
