import { CAPABILITIES, type Capability } from "../ecosystems/types.ts";
import type { Repository } from "../repository/repository.ts";
import { ancestors, basename, dirname, join } from "../repository/paths.ts";
import type { Unit } from "./units.ts";

/** Where each capability can be run from, or null when no runnable command exists. */
export type Loops = Partial<Record<Capability, string | null>>;

interface CommandSource {
  from: string;
  text: string;
  /** Declared by the unit itself, as opposed to shared repo-level sources. */
  own: boolean;
}

const TASK_FILES = [
  "Makefile",
  "makefile",
  "GNUmakefile",
  "justfile",
  "Justfile",
  "Taskfile.yml",
  "Taskfile.yaml",
  "lefthook.yml",
  ".lefthook.yml",
  "lefthook.yaml",
  ".pre-commit-config.yaml",
];

export function detectLoops(repo: Repository, unit: Unit, units: readonly Unit[]): Loops | null {
  const support = unit.ecosystem.tooling;
  if (!support) return null;
  const capabilities = CAPABILITIES.filter((c) => c !== "typecheck" || support.requiresTypecheck);
  if (support.loops === "native") return Object.fromEntries(capabilities.map((c) => [c, "native"]));

  const patterns = support.loops;
  const sources = commandSources(repo, unit, units);
  const ownManifest = join(unit.dir, unit.ecosystem.manifests[0] ?? "");
  return Object.fromEntries(
    capabilities.map((capability) => {
      // shortcut: shared sources (CI, task runners, hooks, parent scripts) are not scoped per directory, so they
      // only count when this unit has the tool configured; parse working-directory/cd if this proves too loose.
      const hit = sources.find((s) => patterns[capability].test(s.text) && (s.own || unit.tooling?.[capability]));
      const namedScript = Object.keys(unit.scripts).some((name) => support.scriptKeys?.[capability].test(name));
      return [capability, hit?.from ?? (namedScript ? ownManifest : null)];
    }),
  );
}

/** Every place a runnable command for this unit can be declared, closest first. */
function commandSources(repo: Repository, unit: Unit, units: readonly Unit[]): CommandSource[] {
  const sources: CommandSource[] = [];
  const own = Object.entries(unit.scripts)
    .map(([name, cmd]) => `${name}: ${cmd}`)
    .join("\n");
  if (own || unit.taskText) {
    sources.push({
      from: join(unit.dir, unit.ecosystem.manifests[0] ?? ""),
      text: `${own}\n${unit.taskText}`,
      own: true,
    });
  }

  for (const dir of ancestors(unit.dir)) {
    for (const name of TASK_FILES) {
      const file = join(dir, name);
      if (repo.hasFile(file)) sources.push({ from: file, text: repo.read(file), own: false });
    }
    for (const hook of repo.files.filter((f) => dirname(f) === join(dir, ".husky") && !basename(f).startsWith("_"))) {
      sources.push({ from: hook, text: repo.read(hook), own: false });
    }
    const parent = units.find((u) => u !== unit && u.ecosystem.id === "node" && u.dir === dir);
    if (parent)
      sources.push({ from: join(dir, "package.json"), text: Object.values(parent.scripts).join("\n"), own: false });
  }

  if (repo.ciConfig) sources.push({ from: "CI workflows", text: repo.ciConfig, own: false });
  return sources;
}
