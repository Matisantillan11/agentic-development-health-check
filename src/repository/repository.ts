import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ancestors, compareNames, join } from "./paths.ts";

/** Read-only view of the audited repository. Checks depend on this, never on the file system. */
export interface Repository {
  readonly root: string;
  /** Project files, relative POSIX paths, sorted. */
  readonly files: readonly string[];
  readonly dirs: readonly string[];
  /** Files tracked by git, or null outside a git repository. */
  readonly trackedFiles: readonly string[] | null;
  /** Concatenated CI pipeline definitions. */
  readonly ciConfig: string;
  hasFile(rel: string): boolean;
  hasDir(rel: string): boolean;
  /** File content, or "" when it cannot be read. */
  read(rel: string): string;
  /** Parsed JSON, or null when missing or invalid. Callers narrow the shape. */
  readJson(rel: string): unknown;
  /** First of `names` found in `dir` or its ancestors. */
  findUp(dir: string, names: readonly string[]): string | null;
}

// Fallback for non-git directories; inside git, .gitignore decides.
const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".vercel",
  ".cache",
  ".output",
  "dist",
  "build",
  "out",
  "coverage",
  "storybook-static",
  "vendor",
  ".venv",
  "venv",
  "__pycache__",
  "target",
  "Pods",
  ".expo",
  "DerivedData",
  ".mypy_cache",
  ".ruff_cache",
  ".pytest_cache",
  ".tox",
  "htmlcov",
  "bin",
  "obj",
]);

const CI_FILE =
  /^\.github\/workflows\/.+\.ya?ml$|^\.gitlab-ci\.yml$|^azure-pipelines\.yml$|^\.circleci\/config\.yml$|^bitbucket-pipelines\.yml$/;

export function openRepository(root: string): Repository {
  const { files, dirs } = projectFiles(root);
  const fileSet = new Set(files);
  const dirSet = new Set(dirs);

  const read = (rel: string): string => {
    try {
      return fs.readFileSync(path.join(root, rel), "utf8");
    } catch {
      return "";
    }
  };

  return {
    root,
    files,
    dirs,
    trackedFiles: gitLsFiles(root),
    ciConfig: files
      .filter((f) => CI_FILE.test(f))
      .map(read)
      .join("\n"),
    hasFile: (rel) => fileSet.has(rel),
    hasDir: (rel) => dirSet.has(rel),
    read,
    readJson(rel) {
      try {
        return JSON.parse(read(rel)) as unknown;
      } catch {
        return null;
      }
    },
    findUp(dir, names) {
      for (const current of ancestors(dir)) {
        for (const name of names) {
          const candidate = join(current, name);
          if (fileSet.has(candidate)) return candidate;
        }
      }
      return null;
    },
  };
}

/** Inside git the project is what git sees (tracked + untracked, minus .gitignore); otherwise a filtered walk. */
function projectFiles(root: string): { files: string[]; dirs: string[] } {
  const walked = walk(root);
  const visible = gitLsFiles(root, ["--cached", "--others", "--exclude-standard"]);
  if (!visible) return walked;

  const keep = new Set(visible);
  const files = walked.files.filter((f) => keep.has(f));
  const parents = new Set(files.flatMap((f) => ancestors(path.posix.dirname(f))));
  return { files, dirs: walked.dirs.filter((d) => parents.has(d)) };
}

function walk(root: string): { files: string[]; dirs: string[] } {
  const files: string[] = [];
  const dirs: string[] = [];
  const visit = (rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => compareNames(a.name, b.name));
    for (const entry of entries) {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isFile()) files.push(child);
      if (!entry.isDirectory() || IGNORED_DIRS.has(entry.name)) continue;
      // A nested .git (repo, submodule or worktree) is a separate project.
      if (fs.existsSync(path.join(root, child, ".git"))) continue;
      dirs.push(child);
      visit(child);
    }
  };
  visit("");
  return { files, dirs };
}

function gitLsFiles(root: string, args: string[] = []): string[] | null {
  const res = spawnSync("git", ["ls-files", ...args], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return res.status === 0 ? res.stdout.split("\n").filter(Boolean) : null;
}
