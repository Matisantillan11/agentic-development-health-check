import type { Repository } from "../repository/repository.ts";
import type { EcosystemId, Ecosystem, Frameworks, Manifest } from "./types.ts";

export type FrameworkCatalog = Partial<Record<keyof Frameworks, Record<string, string>>>;

/** Maps dependency names to framework names, keeping catalog order. */
export function pickFrameworks(catalog: FrameworkCatalog, deps: ReadonlySet<string>): Frameworks {
  const pick = (kind: keyof Frameworks) =>
    Object.entries(catalog[kind] ?? {})
      .filter(([dep]) => deps.has(dep))
      .map(([, name]) => name);
  return { frontend: pick("frontend"), backend: pick("backend"), styling: pick("styling") };
}

export const emptyManifest = (dir: string): Manifest => ({
  dir,
  name: null,
  deps: new Set(),
  scripts: {},
  taskText: "",
});

/** First dependency of `names` the unit declares. */
export const firstDep = (manifest: Manifest, ...names: string[]): string | null =>
  names.find((n) => manifest.deps.has(n)) ?? null;

export const lockfileIn =
  (names: readonly string[]) =>
  (repo: Repository, manifest: Manifest): string | null =>
    repo.findUp(manifest.dir, names);

export const testFileMatching =
  (pattern: RegExp) =>
  (_repo: Repository, file: string): boolean =>
    pattern.test(file);

/** Ecosystems we recognise as project units but do not evaluate yet. */
export function detectedOnly(id: EcosystemId, manifests: string[], language: string): Ecosystem {
  return {
    id,
    manifests,
    readManifest: (_repo, dir) => emptyManifest(dir),
    languageOf: () => language,
    frameworksOf: () => ({ frontend: [], backend: [], styling: [] }),
    findLockfile: () => null,
    isTestFile: () => false,
  };
}
