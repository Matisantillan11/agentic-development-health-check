import assert from "node:assert/strict";
import { test } from "node:test";
import { audit } from "../src/core/audit.ts";
import { recommendations, score } from "../src/core/scoring.ts";
import type { CheckResult } from "../src/core/types.ts";
import { multiProject } from "./fixture.ts";

test("score weights warn as half and ignores info/skip; recommendations are agentic-first", () => {
  const results: CheckResult[] = [
    { category: "security", label: "s", status: "fail", detail: "", weight: 1, fix: "s" },
    { category: "agentic", label: "a1", status: "warn", detail: "", weight: 3, fix: "a1" },
    { category: "agentic", label: "a2", status: "fail", detail: "", weight: 1, fix: "a2" },
    { category: "stack", label: "i", status: "info", detail: "", weight: 1 },
    { category: "quality", label: "q", status: "pass", detail: "", weight: 2 },
  ];
  assert.equal(score(results), Math.round(((1.5 + 2) / 7) * 100));
  assert.equal(score([]), null);
  assert.deepEqual(
    recommendations(results).map((r) => r.label),
    ["a2", "a1", "s"],
  );
});

test("audit is deterministic", () => {
  const root = multiProject();
  assert.equal(JSON.stringify(audit(root)), JSON.stringify(audit(root)));
});

test("audit runs injected steps and reports progress events", () => {
  const events: string[] = [];
  const report = audit(multiProject(), {
    steps: [{ title: "only", run: () => [{ category: "agentic", label: "x", status: "pass", detail: "", weight: 1 }] }],
    onEvent: (e) => events.push(`${e.type}:${e.step.title}`),
  });
  assert.deepEqual(events, ["start:only", "done:only"]);
  assert.equal(report.score, 100);
  assert.equal(report.layout.kind, "multi-project");
});
