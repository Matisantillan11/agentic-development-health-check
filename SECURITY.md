# Security

## Reporting a vulnerability

Do not open a public issue. Report it privately through GitHub's **Security → Report a vulnerability** on this repository, with steps to reproduce and the affected version (`agentic-development-health-check --version`). Expect an acknowledgement within 5 business days.

## Threat model

agentic-development-health-check reads repositories that may be untrusted (third-party code, cloned PRs). The audited content is **input**, never instructions, and the tool must:

- **Never execute audited code**, except when the user explicitly passes `--build`, which runs that repository's own build script with the user's permissions. Only use `--build` on repositories you trust.
- **Never write** to the audited repository and never send its content over the network. The audit is fully offline.
- **Stay within the given path**: reads go through the `Repository` interface (git-visible files under the root). Nested repositories and gitignored paths are skipped.
- **Not hang on hostile input**: every regex applied to file content must run in linear time (no nested or overlapping quantifiers). A ReDoS in the TOML header parser was fixed and is covered by a regression test.
- **Leak nothing sensitive in reports**: it reports paths of tracked `.env`/key files, never their contents.

## Rules for contributors and agents

- Regexes over file content: anchored, no nested quantifiers, no lazy groups next to overlapping `\s*`. Add a hostile-input test for new parsers.
- `eslint-plugin-security` runs in CI. Disabling a rule needs an inline `-- reason`; repo-wide exceptions live in `eslint.config.js` with their justification.
- Do not add runtime dependencies; dev dependencies need a reason in the PR.
- Child processes (`git`, the build) are spawned with argument arrays, never through a shell string built from repository content.
