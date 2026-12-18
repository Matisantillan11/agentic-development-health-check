import { result } from "../core/result.ts";
import type { CheckResult } from "../core/types.ts";
import type { Repository } from "../repository/repository.ts";
import { basename, compareNames } from "../repository/paths.ts";

const MIN_LINES = 5;

/** Shallowest file whose name matches (case-insensitive), optionally only at the repo root. */
export function findDoc(repo: Repository, names: readonly string[], rootOnly = false): string | null {
  const depth = (f: string) => f.split("/").length;
  return (
    repo.files
      .filter((f) => (!rootOnly || !f.includes("/")) && names.includes(basename(f).toLowerCase()))
      .sort((a, b) => depth(a) - depth(b) || compareNames(a, b))[0] ?? null
  );
}

interface DocOptions {
  weight: number;
  fix: string;
  rootOnly?: boolean;
}

/** Pass when the doc exists with real content, warn on stubs, fail when missing. */
export function docCheck(repo: Repository, label: string, names: readonly string[], options: DocOptions): CheckResult {
  const { weight, fix, rootOnly = false } = options;
  const file = findDoc(repo, names, rootOnly);
  if (!file) return result("agentic", label, "fail", "not found", { weight, fix });
  const lines = repo
    .read(file)
    .split("\n")
    .filter((l) => l.trim()).length;
  if (lines < MIN_LINES) return result("agentic", label, "warn", `${file} is a stub (${lines} lines)`, { weight, fix });
  return result("agentic", label, "pass", `${file} (${lines} lines)`, { weight });
}
