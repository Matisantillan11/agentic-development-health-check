import type { Repository } from "../repository/repository.ts";
import { dirname, isInside, join, normalize } from "../repository/paths.ts";
import { firstDep, lockfileIn, pickFrameworks, testFileMatching, type FrameworkCatalog } from "./shared.ts";
import type { Ecosystem, Manifest, Tooling } from "./types.ts";

interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  eslintConfig?: unknown;
  prettier?: unknown;
}

const FRAMEWORKS: FrameworkCatalog = {
  frontend: {
    next: "Next.js",
    nuxt: "Nuxt",
    "@sveltejs/kit": "SvelteKit",
    astro: "Astro",
    "@remix-run/react": "Remix",
    "@react-router/dev": "React Router",
    "@angular/core": "Angular",
    react: "React",
    vue: "Vue",
    svelte: "Svelte",
    "solid-js": "Solid",
    preact: "Preact",
    lit: "Lit",
    "react-native": "React Native",
    expo: "Expo",
    "@builder.io/qwik": "Qwik",
  },
  backend: {
    express: "Express",
    fastify: "Fastify",
    "@nestjs/core": "NestJS",
    hono: "Hono",
    koa: "Koa",
    "@trpc/server": "tRPC",
    "@hapi/hapi": "hapi",
    "@apollo/server": "Apollo Server",
  },
  styling: {
    tailwindcss: "Tailwind CSS",
    "styled-components": "styled-components",
    "@emotion/react": "Emotion",
    sass: "Sass",
    "@vanilla-extract/css": "vanilla-extract",
    "@pandacss/dev": "Panda CSS",
  },
};

const LOCKFILES = ["pnpm-lock.yaml", "yarn.lock", "package-lock.json", "bun.lock", "bun.lockb", "npm-shrinkwrap.json"];

const LINT_CONFIGS = [
  "eslint.config.js",
  "eslint.config.mjs",
  "eslint.config.cjs",
  "eslint.config.ts",
  "eslint.config.mts",
  ".eslintrc",
  ".eslintrc.js",
  ".eslintrc.cjs",
  ".eslintrc.json",
  ".eslintrc.yml",
  ".eslintrc.yaml",
  "biome.json",
  "biome.jsonc",
  ".oxlintrc.json",
];
const FORMAT_CONFIGS = [
  ".prettierrc",
  ".prettierrc.json",
  ".prettierrc.json5",
  ".prettierrc.js",
  ".prettierrc.cjs",
  ".prettierrc.mjs",
  ".prettierrc.yml",
  ".prettierrc.yaml",
  ".prettierrc.toml",
  "prettier.config.js",
  "prettier.config.cjs",
  "prettier.config.mjs",
  "prettier.config.ts",
  "biome.json",
  "biome.jsonc",
  "dprint.json",
];

const readPackage = (repo: Repository, dir: string): PackageJson =>
  (repo.readJson(join(dir, "package.json")) as PackageJson | null) ?? {};

/** Follows relative "extends" so a strict base config counts. */
function isStrict(repo: Repository, tsconfig: string, depth = 0): boolean {
  const text = repo.read(tsconfig);
  if (/"strict"\s*:\s*true/.test(text)) return true;
  if (/"strict"\s*:\s*false/.test(text) || depth > 4) return false;
  const parent = /"extends"\s*:\s*"([^"]+)"/.exec(text)?.[1];
  if (!parent) return false;
  if (parent.includes("strict")) return true;
  if (!parent.startsWith(".")) return false;
  const next = normalize(join(dirname(tsconfig), parent.endsWith(".json") ? parent : `${parent}.json`));
  return isStrict(repo, next, depth + 1);
}

function detect(repo: Repository, manifest: Manifest): Tooling {
  const pkg = readPackage(repo, manifest.dir);
  const tsconfig = repo.findUp(manifest.dir, ["tsconfig.json"]);
  return {
    lint: repo.findUp(manifest.dir, LINT_CONFIGS) ?? (pkg.eslintConfig ? "package.json#eslintConfig" : null),
    format: repo.findUp(manifest.dir, FORMAT_CONFIGS) ?? (pkg.prettier ? "package.json#prettier" : null),
    typecheck: tsconfig,
    test: firstDep(manifest, "vitest", "jest", "mocha", "ava", "@playwright/test", "playwright", "cypress", "uvu"),
    coverage: firstDep(manifest, "@vitest/coverage-v8", "@vitest/coverage-istanbul", "jest", "c8", "nyc"),
    strict: tsconfig ? isStrict(repo, tsconfig) : null,
  };
}

export const node: Ecosystem = {
  id: "node",
  manifests: ["package.json"],
  readManifest(repo, dir) {
    const pkg = readPackage(repo, dir);
    return {
      dir,
      name: pkg.name ?? null,
      deps: new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies })),
      scripts: { ...pkg.scripts },
      taskText: "",
    };
  },
  languageOf: (repo, manifest) =>
    manifest.deps.has("typescript") || repo.findUp(manifest.dir, ["tsconfig.json"]) ? "TypeScript" : "JavaScript",
  frameworksOf(repo, manifest) {
    const frameworks = pickFrameworks(FRAMEWORKS, manifest.deps);
    const cssModules = repo.files.some((f) => isInside(manifest.dir, f) && /\.module\.(?:css|scss)$/.test(f));
    if (cssModules) frameworks.styling.push("CSS Modules");
    return frameworks;
  },
  findLockfile: lockfileIn(LOCKFILES),
  isTestFile: testFileMatching(/\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)__tests__\/.+\.[cm]?[jt]sx?$/),
  tooling: {
    detect,
    requiresTypecheck: true,
    loops: {
      lint: /\b(?:eslint|biome (?:lint|check)|oxlint|next lint|stylelint)\b/,
      typecheck: /\b(?:tsc|vue-tsc|svelte-check|astro check)\b/,
      test: /\b(?:vitest|jest|mocha|ava|playwright test|node --test|cypress run)\b/,
      format: /\b(?:prettier|biome format|dprint)\b/,
    },
    scriptKeys: { lint: /lint/, typecheck: /type|tsc/, test: /^test/, format: /format|prettier/ },
  },
};
