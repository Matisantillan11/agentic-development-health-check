# AGENTS.md

Deterministic CLI that audits a repository and recommends how to make it agentic-development first. TypeScript, Node built-ins only (no runtime dependencies).

## Commands

| Task         | Command                           |
| ------------ | --------------------------------- |
| Run from src | `npm run dev -- <path>`           |
| Test         | `npm test`                        |
| Typecheck    | `npm run check:types`             |
| Lint         | `npm run check:lint` / `fix:lint` |
| Format       | `npm run format` / `check:format` |
| Build        | `npm run build`                   |

Run `check:lint`, `check:types`, `test` and `check:format` before finishing any change. Never silence a lint rule without a `-- reason`; see SECURITY.md before touching regexes or file access.

## Architecture

```
src/
  cli.ts            Composition root: args, wiring, exit codes
  core/             Audit orchestration, result helpers, scoring (no I/O)
  repository/       Read-only file access (Repository interface), paths, TOML reader
  ecosystems/       One adapter per language implementing `Ecosystem`; registry in index.ts
  project/          Project units, feedback loops, layout, ProjectContext
  checks/           One file per audit step; each step is a list of small `Check` functions
  report/           Console rendering
test/               node:test suites + fixture helpers
```

Dependency direction: `cli → core → checks → project → ecosystems → repository`. Checks read through `Repository`, never `fs` (except build outputs and coverage reports, which git ignores).

## Conventions

- **Determinism first**: same files, same report. Sort anything iterated from the file system; no network, no clocks in results (except `--build` timing).
- **Add a language** by implementing `Ecosystem` in `src/ecosystems/<name>.ts` and registering it in `index.ts`. Do not branch on ecosystem ids inside checks.
- **Add a rule** by writing a `Check` in the matching `src/checks/<step>.ts` and adding it to that step's list. Use `perUnit` when the rule applies per project unit.
- Every recommendation (`fix`) must explain why it helps agents, not only what to change.
- Imports use `.ts` extensions (rewritten to `.js` on build). Only erasable TypeScript syntax: no enums, namespaces or parameter properties.
- Tests go through public functions and fixtures (`test/fixture.ts`); every new rule gets a passing and a failing case.
- Never commit generated `dist/`.
