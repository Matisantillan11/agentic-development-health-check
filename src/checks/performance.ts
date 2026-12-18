import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { perUnit, result, type Verdict } from "../core/result.ts";
import { stepOf, type Check } from "../core/types.ts";
import { depsPresent, type ProjectContext } from "../project/context.ts";
import type { Unit } from "../project/units.ts";
import { basename, join } from "../repository/paths.ts";
import { EMPTY_STATS, measureAssets, mergeStats } from "./assets.ts";

const BUILD_OUTPUTS = [".next/static", "dist", "build", "out", ".output/public", ".svelte-kit/output/client"];
const BUILD_TIMEOUT_MS = 10 * 60 * 1000;
const KB = 1024;

const kb = (bytes: number) => `${Math.round(bytes / KB)} KB`;
const frontendUnits = (ctx: ProjectContext) => ctx.codeUnits.filter((u) => u.frontend.length > 0);

function runBuild(ctx: ProjectContext, unit: Unit): Verdict {
  const started = Date.now();
  const res = spawnSync(unit.packageManager ?? "npm", ["run", "build"], {
    cwd: path.join(ctx.repo.root, unit.dir),
    encoding: "utf8",
    timeout: BUILD_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === "win32",
  });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  if (res.status === 0)
    return { status: seconds < 60 ? "pass" : seconds < 180 ? "warn" : "fail", detail: `${seconds}s` };
  const lastLine = `${res.stderr}${res.stdout}`.trim().split("\n").at(-1);
  return { status: "fail", detail: `failed after ${seconds}s: ${lastLine || res.error?.message || "unknown error"}` };
}

const build: Check = (ctx, { build }) =>
  build
    ? perUnit(
        "performance",
        "Build",
        ctx.codeUnits.filter((u) => u.ecosystem.id === "node"),
        (unit) => (unit.scripts.build ? runBuild(ctx, unit) : null),
        {
          weight: 2,
          fix: "Fix or speed up the production build (caching, fewer heavy deps, incremental builds). Agents iterate as fast as your build lets them.",
        },
      )
    : null;

// Graded on the heaviest chunk: total size grows with route count, a single huge chunk is what blocks loading.
function assetVerdict(ctx: ProjectContext, unit: Unit): Verdict | null {
  const outputs = BUILD_OUTPUTS.map((o) => join(unit.dir, o)).filter((rel) =>
    fs.existsSync(path.join(ctx.repo.root, rel)),
  );
  if (!outputs.length) return null;
  const stats = outputs.map((rel) => measureAssets(path.join(ctx.repo.root, rel))).reduce(mergeStats, EMPTY_STATS);
  const largest = stats.largest.file ? path.relative(ctx.repo.root, stats.largest.file) : "none";
  const status = stats.largest.gzip < 150 * KB ? "pass" : stats.largest.gzip < 350 * KB ? "warn" : "fail";
  return {
    status,
    detail: `largest chunk ${kb(stats.largest.gzip)} gzip (${largest}) · total ${kb(stats.gzip)} gzip in ${stats.files} files`,
  };
}

const clientAssets: Check = (ctx, { build }) => {
  const units = frontendUnits(ctx);
  const check = perUnit("performance", "Client assets (JS+CSS)", units, (unit) => assetVerdict(ctx, unit), {
    weight: 2,
    fix: "Reduce shipped JS/CSS: code-split routes, lazy-load heavy widgets, drop unused dependencies.",
  });
  if (check.status === "skip")
    check.detail = units.length ? `no build output found${build ? "" : "; run with --build"}` : "no frontend units";
  return check;
};

const performanceBudget: Check = (ctx) => {
  if (!frontendUnits(ctx).length) return null;
  const found =
    depsPresent(ctx, ["@lhci/cli", "size-limit", "bundlesize", "@size-limit/preset-app"]).length > 0 ||
    ctx.repo.files.some((f) => /^\.?lighthouserc\.(?:js|cjs|json|ya?ml)$/.test(basename(f))) ||
    /lighthouse|lhci/i.test(ctx.repo.ciConfig);
  return result(
    "performance",
    "Performance budget",
    found ? "pass" : "warn",
    found ? "configured" : "no Lighthouse CI / size-limit",
    {
      weight: 1,
      fix: "Add a performance budget (Lighthouse CI or size-limit) in CI so regressions introduced by agents fail the build.",
    },
  );
};

export const performanceStep = stepOf("Measuring performance", [build, clientAssets, performanceBudget]);
