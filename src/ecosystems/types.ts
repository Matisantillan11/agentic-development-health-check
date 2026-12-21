import type { Repository } from "../repository/repository.ts";

export type EcosystemId = "node" | "python" | "go" | "rust" | "ruby" | "php" | "dotnet" | "jvm" | "dart" | "swift";

/** Feedback loops an agent needs to verify its own work. */
export const CAPABILITIES = ["lint", "typecheck", "test", "format"] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** What a project unit declares in its manifest. */
export interface Manifest {
  dir: string;
  name: string | null;
  deps: ReadonlySet<string>;
  /** Declared commands (package scripts, composer scripts). */
  scripts: Readonly<Record<string, string>>;
  /** Raw task-runner definitions embedded in the manifest (poe, pdm, hatch scripts). */
  taskText: string;
}

export interface Frameworks {
  frontend: string[];
  backend: string[];
  styling: string[];
}

/** Evidence (config file or tool name) per tool, or null when absent. */
export interface Tooling extends Record<Capability, string | null> {
  coverage: string | null;
  /** null when the unit has no type checker to be strict about. */
  strict: boolean | null;
}

/** Optional part of an ecosystem: only ecosystems with it get tooling and feedback-loop checks. */
export interface ToolingSupport {
  detect(repo: Repository, manifest: Manifest): Tooling;
  /** Command patterns per capability, or "native" when the toolchain ships all of them. */
  loops: Record<Capability, RegExp> | "native";
  /** Dynamically typed ecosystems do not require a type checker. */
  requiresTypecheck: boolean;
  /** Script names that count as a capability even when the command delegates (e.g. "test": "turbo test"). */
  scriptKeys?: Record<Capability, RegExp>;
}

/** Everything the audit knows about one language ecosystem. Add a new one by implementing this. */
export interface Ecosystem {
  readonly id: EcosystemId;
  /** Files whose presence makes a directory a project unit of this ecosystem; "*.ext" matches by extension. */
  readonly manifests: readonly string[];
  /** Manifests below a unit of this ecosystem belong to it (a .NET solution builds the projects beneath it). */
  readonly nestsUnits?: boolean;
  readManifest(repo: Repository, dir: string): Manifest;
  languageOf(repo: Repository, manifest: Manifest): string;
  frameworksOf(repo: Repository, manifest: Manifest): Frameworks;
  findLockfile(repo: Repository, manifest: Manifest): string | null;
  isTestFile(repo: Repository, file: string): boolean;
  readonly tooling?: ToolingSupport;
}
