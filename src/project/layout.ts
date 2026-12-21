import type { Repository } from "../repository/repository.ts";
import type { Unit } from "./units.ts";

export interface Layout {
  /** unknown: no recognised manifest, so nothing is guessed. */
  kind: "monorepo" | "multi-project" | "single" | "unknown";
  /** Workspace tools found (pnpm workspaces, Turborepo, ...). */
  tools: string[];
  /** Number of folders holding code units (orchestrators excluded); one folder with two stacks is one project. */
  units: number;
}

const WORKSPACE_FILES: [file: string, tool: string][] = [
  ["turbo.json", "Turborepo"],
  ["nx.json", "Nx"],
  ["lerna.json", "Lerna"],
  ["rush.json", "Rush"],
  ["go.work", "Go workspaces"],
];

function workspaceTools(repo: Repository): string[] {
  const tools: string[] = [];
  if (/^packages\s*:/m.test(repo.read("pnpm-workspace.yaml"))) tools.push("pnpm workspaces");
  if ((repo.readJson("package.json") as { workspaces?: unknown } | null)?.workspaces) tools.push("npm/yarn workspaces");
  for (const [file, tool] of WORKSPACE_FILES) if (repo.hasFile(file)) tools.push(tool);
  if (/^\[workspace\]/m.test(repo.read("Cargo.toml"))) tools.push("Cargo workspaces");
  if (/^\[tool\.uv\.workspace\]/m.test(repo.read("pyproject.toml"))) tools.push("uv workspaces");
  return tools;
}

/** Unknown without units, monorepo when a workspace tool exists, multi-project with 2+ code units without one, otherwise single. */
export function detectLayout(repo: Repository, units: readonly Unit[]): Layout {
  const tools = workspaceTools(repo);
  const code = new Set(units.filter((u) => !u.orchestrator).map((u) => u.dir)).size;
  const kind = !units.length ? "unknown" : tools.length ? "monorepo" : code > 1 ? "multi-project" : "single";
  return { kind, tools, units: code };
}
