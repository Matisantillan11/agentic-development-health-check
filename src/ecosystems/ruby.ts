import { join } from "../repository/paths.ts";
import { firstDep, lockfileIn, pickFrameworks, testFileMatching } from "./shared.ts";
import type { Ecosystem } from "./types.ts";

const FRAMEWORKS = { backend: { rails: "Rails", sinatra: "Sinatra" } };
const STYLE_CONFIGS = [".rubocop.yml", ".standard.yml"];

export const ruby: Ecosystem = {
  id: "ruby",
  manifests: ["Gemfile"],
  readManifest: (repo, dir) => ({
    dir,
    name: null,
    deps: new Set(
      [...repo.read(join(dir, "Gemfile")).matchAll(/^\s*gem\s+["']([^"']+)["']/gm)].flatMap((m) =>
        m[1] ? [m[1]] : [],
      ),
    ),
    scripts: {},
    taskText: "",
  }),
  languageOf: () => "Ruby",
  frameworksOf: (_repo, manifest) => pickFrameworks(FRAMEWORKS, manifest.deps),
  findLockfile: lockfileIn(["Gemfile.lock"]),
  isTestFile: testFileMatching(/_(?:spec|test)\.rb$/),
  tooling: {
    requiresTypecheck: false,
    loops: {
      lint: /\b(?:rubocop|standardrb)\b/,
      typecheck: /\b(?:srb tc|steep check)\b/,
      test: /\b(?:rspec|rails test|rake test)\b/,
      format: /\b(?:rubocop -a|standardrb --fix)\b/,
    },
    detect(repo, manifest) {
      const style = repo.findUp(manifest.dir, STYLE_CONFIGS) ?? firstDep(manifest, "rubocop", "standard");
      return {
        lint: style,
        format: style,
        typecheck: repo.findUp(manifest.dir, ["sorbet/config", "Steepfile"]) ?? firstDep(manifest, "sorbet", "steep"),
        test:
          firstDep(manifest, "rspec", "rspec-rails", "minitest") ??
          (repo.hasDir(join(manifest.dir, "spec")) ? "spec/" : null),
        coverage: firstDep(manifest, "simplecov"),
        strict: null,
      };
    },
  },
};
