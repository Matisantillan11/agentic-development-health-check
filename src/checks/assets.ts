import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

export interface AssetStats {
  raw: number;
  gzip: number;
  files: number;
  /** Heaviest render-blocking file (web workers excluded). */
  largest: { file: string | null; gzip: number };
}

export const EMPTY_STATS: AssetStats = { raw: 0, gzip: 0, files: 0, largest: { file: null, gzip: 0 } };

const ASSET = /\.(?:m?js|css)$/;
// Web workers run off the main thread, so they never block rendering.
const WORKER = /[.-]worker[.-]/i;

/** Sizes of the JS/CSS files under an absolute build-output directory. */
export function measureAssets(dir: string): AssetStats {
  const stats = structuredClone(EMPTY_STATS);
  for (const file of listFiles(dir).filter((f) => ASSET.test(f))) {
    const buffer = fs.readFileSync(file);
    const gzip = zlib.gzipSync(buffer).length;
    stats.raw += buffer.length;
    stats.gzip += gzip;
    stats.files++;
    if (!WORKER.test(path.basename(file)) && gzip > stats.largest.gzip) stats.largest = { file, gzip };
  }
  return stats;
}

export function mergeStats(a: AssetStats, b: AssetStats): AssetStats {
  return {
    raw: a.raw + b.raw,
    gzip: a.gzip + b.gzip,
    files: a.files + b.files,
    largest: b.largest.gzip > a.largest.gzip ? b.largest : a.largest,
  };
}

function listFiles(dir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  // Sorted so ties on the largest file resolve the same way every run.
  return entries
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) return listFiles(child);
      return entry.isFile() ? [child] : [];
    });
}
