# Contributing

Thanks for improving agentic-development-health-check. This guide applies to humans and coding agents alike; agents should also read [AGENTS.md](AGENTS.md).

## Setup

Requires Node >= 22.18 for development (TypeScript runs natively; the published build supports Node >= 20.10).

```bash
npm install
npm run dev -- ../some-project
```

## Workflow

1. Branch from `main`: `feat/<topic>`, `fix/<topic>`, `chore/<topic>` or `docs/<topic>`. Never push directly to `main`.
2. Make the change with its tests and docs in the same branch.
3. Run the full check before opening a PR:

   ```bash
   npm run check:lint && npm run check:types && npm test && npm run check:format
   ```

4. Open a PR. CI runs the same checks plus the build.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`. Keep each commit to one coherent change.

## Adding a check or an ecosystem

- **New rule**: add a `Check` to the matching file in `src/checks/` and register it in that step's list. Use `perUnit` when it applies per project unit.
- **New language**: implement `Ecosystem` in `src/ecosystems/<name>.ts` and register it in `src/ecosystems/index.ts`. Checks must not branch on ecosystem ids.
- Every recommendation (`fix`) must say why it helps agents, not only what to change.
- Results must stay deterministic: sort anything read from the file system, no network calls.

## Definition of done

- [ ] Tests cover a passing and a failing case for each new or changed rule, through public functions and `test/fixture.ts`.
- [ ] Lint, types, tests and format pass locally.
- [ ] Audit output checked against at least one real repository (`npm run dev -- <path>`), and any score change is explained in the PR.
- [ ] README updated when commands, options, checks or scoring change.
- [ ] No new runtime dependency (dev dependencies are fine when justified).

## Releasing

See the Publishing section in [README.md](README.md). Only maintainers create releases.
