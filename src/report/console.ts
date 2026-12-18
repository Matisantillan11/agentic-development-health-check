import type { AuditEvent, AuditReport } from "../core/audit.ts";
import { SCORED_CATEGORIES, type CheckResult, type Status } from "../core/types.ts";

export const ICONS: Record<Status, string> = { pass: "✅", warn: "⚠️ ", fail: "❌", info: "ℹ️ ", skip: "⏭️ " };

interface ConsoleReporterOptions {
  color: boolean;
  write?: (line: string) => void;
}

/** Renders audit progress and the final summary as human-readable terminal output. */
export function createConsoleReporter({
  color,
  write = (line) => {
    console.log(line);
  },
}: ConsoleReporterOptions) {
  const bold = (s: string) => (color ? `\x1b[1m${s}\x1b[0m` : s);
  const dim = (s: string) => (color ? `\x1b[2m${s}\x1b[0m` : s);
  const bar = (n: number) => "█".repeat(Math.round(n / 10)).padEnd(10, "░");
  const count = (report: AuditReport, status: Status) => report.results.filter((r) => r.status === status).length;

  const printResult = (r: CheckResult) => {
    write(`  ${ICONS[r.status]} ${r.label}${r.detail ? dim(` — ${r.detail}`) : ""}`);
    for (const u of r.units ?? []) write(`      ${ICONS[u.status]} ${u.unit}${dim(` — ${u.detail}`)}`);
  };

  return {
    // Arrow properties so each method can be passed as a callback (e.g. onEvent).
    header: (root: string) => {
      write(`🔎 ${bold("agentic-development-health-check")} ${dim(root)}`);
    },

    onEvent: (event: AuditEvent) => {
      if (event.type === "start") write(`\n▶ ${bold(`[${event.index + 1}/${event.total}] ${event.step.title}`)}`);
      else event.results.forEach(printResult);
    },

    summary: (report: AuditReport) => {
      write(`\n${"━".repeat(60)}`);
      write(`📊 ${bold(`Project health: ${report.score}/100 · ${report.grade}`)}\n`);
      for (const category of SCORED_CATEGORIES) {
        const value = report.categories[category];
        write(`  ${category.padEnd(13)} ${value === null ? dim("n/a") : `${bar(value)} ${value}`}`);
      }
      write(
        `\n  ${ICONS.pass} ${count(report, "pass")} passed · ${ICONS.warn}${count(report, "warn")} warnings · ` +
          `${ICONS.fail} ${count(report, "fail")} failed · ${ICONS.skip}${count(report, "skip")} skipped`,
      );

      if (!report.recommendations.length) {
        write(`\n🎉 ${bold("Nothing to recommend. This project is agentic-ready.")}`);
        return;
      }
      write(`\n🧭 ${bold("Recommendations (agentic-first)")}\n`);
      report.recommendations.forEach((r, i) => {
        write(`  ${String(i + 1).padStart(2)}. ${ICONS[r.status]} ${bold(`[${r.category}] ${r.label}`)}`);
        write(`      ${r.fix ?? ""}`);
      });
    },
  };
}
