import type { Repository } from "../repository/repository.ts";
import { join } from "../repository/paths.ts";
import { firstDep, lockfileIn, pickFrameworks, testFileMatching, type FrameworkCatalog } from "./shared.ts";
import type { Ecosystem } from "./types.ts";

interface ComposerJson {
  name?: string;
  require?: Record<string, string>;
  "require-dev"?: Record<string, string>;
  scripts?: Record<string, string | string[]>;
}

const FRAMEWORKS: FrameworkCatalog = {
  backend: {
    "laravel/framework": "Laravel",
    "laravel/lumen-framework": "Lumen",
    "symfony/framework-bundle": "Symfony",
  },
  frontend: { "livewire/livewire": "Livewire" },
};
// Larastan is PHPStan with Laravel rules; it also runs as the type checker.
const ANALYSER_DEPS = ["phpstan/phpstan", "larastan/larastan", "nunomaduro/larastan", "vimeo/psalm"];
const ANALYSERS = ["phpstan.neon", "phpstan.neon.dist", "psalm.xml"];
const PHPUNIT = ["phpunit.xml", "phpunit.xml.dist"];

const readComposer = (repo: Repository, dir: string): ComposerJson =>
  (repo.readJson(join(dir, "composer.json")) as ComposerJson | null) ?? {};

export const php: Ecosystem = {
  id: "php",
  manifests: ["composer.json"],
  readManifest(repo, dir) {
    const composer = readComposer(repo, dir);
    const scripts = Object.fromEntries(
      Object.entries(composer.scripts ?? {}).map(([name, cmd]) => [name, Array.isArray(cmd) ? cmd.join(" && ") : cmd]),
    );
    return {
      dir,
      name: composer.name ?? null,
      deps: new Set(Object.keys({ ...composer.require, ...composer["require-dev"] })),
      scripts,
      taskText: "",
    };
  },
  languageOf: () => "PHP",
  frameworksOf: (_repo, manifest) => pickFrameworks(FRAMEWORKS, manifest.deps),
  findLockfile: lockfileIn(["composer.lock"]),
  isTestFile: testFileMatching(/Test\.php$/),
  tooling: {
    requiresTypecheck: true,
    loops: {
      lint: /\b(?:phpstan|psalm|phpcs)\b/,
      typecheck: /\b(?:phpstan|psalm)\b/,
      test: /\b(?:phpunit|pest)\b|\bartisan\s+test\b/,
      format: /\b(?:php-cs-fixer|pint)\b/,
    },
    detect(repo, manifest) {
      const up = (names: string[]) => repo.findUp(manifest.dir, names);
      const phpunit = up(PHPUNIT);
      return {
        lint:
          up([...ANALYSERS, "phpcs.xml", "phpcs.xml.dist"]) ??
          firstDep(manifest, ...ANALYSER_DEPS, "squizlabs/php_codesniffer"),
        format:
          up([".php-cs-fixer.php", ".php-cs-fixer.dist.php", "pint.json"]) ??
          firstDep(manifest, "friendsofphp/php-cs-fixer", "laravel/pint"),
        typecheck: up(ANALYSERS) ?? firstDep(manifest, ...ANALYSER_DEPS),
        test: phpunit ?? firstDep(manifest, "phpunit/phpunit", "pestphp/pest"),
        coverage: phpunit && repo.read(phpunit).includes("<coverage") ? "phpunit coverage" : null,
        strict: null,
      };
    },
  },
};
