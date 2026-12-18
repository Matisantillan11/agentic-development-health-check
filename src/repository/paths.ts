import path from "node:path";

// Repository paths are always POSIX and relative to the repo root ("." is the root itself).
export const basename = (file: string): string => path.posix.basename(file);
export const dirname = (file: string): string => path.posix.dirname(file);
export const join = (...parts: string[]): string => path.posix.join(...parts);
export const normalize = (file: string): string => path.posix.normalize(file);

export const compareNames = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const isInside = (dir: string, file: string): boolean => dir === "." || file.startsWith(`${dir}/`);

/** The directory itself followed by each parent up to the repo root. */
export function ancestors(dir: string): string[] {
  const dirs: string[] = [];
  for (let current = dir; ; current = dirname(current)) {
    dirs.push(current);
    if (current === ".") return dirs;
  }
}
