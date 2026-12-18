import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { test } from "node:test";
import { multiProject } from "./fixture.ts";

const CLI = new URL("../src/cli.ts", import.meta.url).pathname;
const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

test("prints the version from package.json", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  const res = run("--version");
  assert.equal(res.status, 0);
  assert.equal(res.stdout.trim(), pkg.version);
});

test("--json prints a parseable report", () => {
  const res = run(multiProject(), "--json");
  assert.equal(res.status, 0);
  const report = JSON.parse(res.stdout) as { score: number; layout: { kind: string } };
  assert.equal(report.layout.kind, "multi-project");
  assert.equal(typeof report.score, "number");
});

test("prints steps with status icons and a health summary", () => {
  const res = run(multiProject());
  assert.equal(res.status, 0);
  assert.match(res.stdout, /▶ \[1\/7\] Detecting stack and repository layout/);
  assert.match(res.stdout, /✅/);
  assert.match(res.stdout, /❌/);
  assert.match(res.stdout, /Project health: \d+\/100/);
});

test("rejects unknown options and missing directories", () => {
  const unknown = run("--nope");
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown option '--nope'/);

  const missing = run("/definitely/not/here");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Not a directory/);
});
