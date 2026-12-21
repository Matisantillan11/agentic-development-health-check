import { ecosystemForManifest } from "../ecosystems/index.ts";
import type { Ecosystem, Frameworks, Manifest, Tooling } from "../ecosystems/types.ts";
import type { Repository } from "../repository/repository.ts";
import { basename, compareNames, dirname, isInside } from "../repository/paths.ts";
import { detectLoops, type Loops } from "./loops.ts";

/** A directory holding a manifest of one ecosystem. One directory can host several units. */
export interface Unit extends Manifest, Frameworks {
  /** Display name: the directory, plus the ecosystem when the directory hosts several. */
  label: string;
  ecosystem: Ecosystem;
  language: string;
  /** A package.json without dependencies only runs other units' commands. */
  orchestrator: boolean;
  lockfile: string | null;
  packageManager: string | null;
  /** null for ecosystems without tooling support. */
  tooling: Tooling | null;
  loops: Loops | null;
}

// Directories whose manifests are test data or samples, never the product.
// wwwroot is a static web root: manifests there are vendored client libraries.
const IGNORED_SEGMENTS = new Set([
  "fixtures",
  "__fixtures__",
  "testdata",
  "test-fixtures",
  "examples",
  "example",
  "wwwroot",
]);

const PACKAGE_MANAGERS: Record<string, string> = {
  "pnpm-lock.yaml": "pnpm",
  "yarn.lock": "yarn",
  "package-lock.json": "npm",
  "npm-shrinkwrap.json": "npm",
  "bun.lock": "bun",
  "bun.lockb": "bun",
  "uv.lock": "uv",
  "poetry.lock": "poetry",
  "Pipfile.lock": "pipenv",
  "pdm.lock": "pdm",
  "composer.lock": "composer",
};

export function discoverUnits(repo: Repository): Unit[] {
  const units = findManifests(repo).map(({ dir, ecosystem }) => createUnit(repo, dir, ecosystem));
  labelUnits(units);
  // Loops need every unit: parent package.json scripts can drive child units.
  for (const unit of units) unit.loops = detectLoops(repo, unit, units);
  return units;
}

function findManifests(repo: Repository): { dir: string; ecosystem: Ecosystem }[] {
  const found = new Map<string, { dir: string; ecosystem: Ecosystem }>();
  for (const file of repo.files) {
    const dir = dirname(file);
    if (dir.split("/").some((segment) => IGNORED_SEGMENTS.has(segment))) continue;
    const ecosystem = ecosystemForManifest(basename(file));
    if (ecosystem) found.set(`${dir}\0${ecosystem.id}`, { dir, ecosystem });
  }
  const all = [...found.values()];
  const insideOther = (m: { dir: string; ecosystem: Ecosystem }, sameEcosystem: boolean) =>
    all.some(
      (o) => o !== m && (o.ecosystem === m.ecosystem) === sameEcosystem && (o.dir === m.dir || isInside(o.dir, m.dir)),
    );
  return all
    .filter((m) => !(m.ecosystem.nestsUnits && insideOther(m, true)))
    .filter((m) => !(isAssetManifest(repo, m) && insideOther(m, false)))
    .sort((a, b) => compareNames(a.dir, b.dir) || compareNames(a.ecosystem.id, b.ecosystem.id));
}

// Backend frameworks' asset bundler plugins: the package.json only builds the host app's CSS/JS.
const ASSET_BUNDLERS = ["laravel-vite-plugin", "laravel-mix", "@symfony/webpack-encore"];

/**
 * A package.json that only serves its host project: it pulls client libraries without scripts (ABP, Django, Rails),
 * or it runs a backend framework's asset bundler without any frontend framework (Laravel Vite, Symfony Encore).
 */
function isAssetManifest(repo: Repository, { dir, ecosystem }: { dir: string; ecosystem: Ecosystem }): boolean {
  if (ecosystem.id !== "node") return false;
  const manifest = ecosystem.readManifest(repo, dir);
  if (!Object.keys(manifest.scripts).length) return manifest.deps.size > 0;
  return ASSET_BUNDLERS.some((d) => manifest.deps.has(d)) && !ecosystem.frameworksOf(repo, manifest).frontend.length;
}

function createUnit(repo: Repository, dir: string, ecosystem: Ecosystem): Unit {
  const manifest = ecosystem.readManifest(repo, dir);
  const lockfile = ecosystem.findLockfile(repo, manifest);
  return {
    ...manifest,
    ...ecosystem.frameworksOf(repo, manifest),
    label: dir,
    ecosystem,
    language: ecosystem.languageOf(repo, manifest),
    orchestrator: ecosystem.id === "node" && manifest.deps.size === 0,
    lockfile,
    packageManager: PACKAGE_MANAGERS[basename(lockfile ?? "")] ?? null,
    tooling: ecosystem.tooling?.detect(repo, manifest) ?? null,
    loops: null,
  };
}

function labelUnits(units: Unit[]): void {
  const perDir = new Map<string, number>();
  for (const unit of units) perDir.set(unit.dir, (perDir.get(unit.dir) ?? 0) + 1);
  for (const unit of units) {
    const dir = unit.dir === "." ? "(root)" : unit.dir;
    unit.label = (perDir.get(unit.dir) ?? 0) > 1 ? `${dir} [${unit.ecosystem.id}]` : dir;
  }
}
