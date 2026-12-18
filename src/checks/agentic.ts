import { perUnit, result, type Verdict } from "../core/result.ts";
import { stepOf, type Check } from "../core/types.ts";
import type { Unit } from "../project/units.ts";
import { docCheck, findDoc } from "./docs.ts";

const readme: Check = ({ repo }) =>
  docCheck(repo, "README.md", ["readme.md"], {
    weight: 3,
    rootOnly: true,
    fix: "Write a README.md with purpose, setup, scripts and project layout. It is the first file humans and agents read to orient themselves.",
  });

const contribution: Check = ({ repo }) =>
  docCheck(repo, "CONTRIBUTION.md", ["contribution.md", "contributing.md"], {
    weight: 2,
    rootOnly: true,
    fix: "Add CONTRIBUTION.md with branching, commit conventions, review rules and the definition of done, so agents ship changes the way your team expects.",
  });

const agentsMd: Check = ({ repo }) => {
  const check = docCheck(repo, "AGENTS.md", ["agents.md"], {
    weight: 3,
    rootOnly: true,
    fix: "Create AGENTS.md: the entry point for coding agents. Include stack, exact commands per unit (install/dev/test/lint/typecheck), architecture map, conventions, and what agents must never do.",
  });
  if (check.status !== "fail" || !findDoc(repo, ["claude.md"], true)) return check;
  return result("agentic", "AGENTS.md", "warn", "only CLAUDE.md found", {
    weight: 3,
    fix: "Move the content of CLAUDE.md into AGENTS.md (the cross-agent standard) and make CLAUDE.md point to it, so every agent reads the same instructions.",
  });
};

const foundations: Check = ({ repo, hasFrontend }) =>
  hasFrontend
    ? docCheck(repo, "FOUNDATIONS.md", ["foundations.md"], {
        weight: 3,
        fix: "Add FOUNDATIONS.md documenting tokens, color roles, typography, spacing, breakpoints and theming, so agents compose UI from your primitives instead of inventing values.",
      })
    : null;

const design: Check = ({ repo, hasFrontend }) =>
  hasFrontend
    ? docCheck(repo, "DESIGN.md", ["design.md"], {
        weight: 3,
        fix: "Add DESIGN.md describing the design system: components, variants, usage rules and do/don't examples. It is the contract agents follow when building UI.",
      })
    : null;

function loopVerdict(unit: Unit): Verdict | null {
  if (!unit.loops) return null;
  const entries = Object.entries(unit.loops);
  const missing = entries.filter(([, from]) => !from).map(([capability]) => capability);
  const found = entries.flatMap(([capability, from]) => (from ? [`${capability} (${from})`] : [])).join(", ");
  if (!missing.length) return { status: "pass", detail: found };
  const status = unit.loops.test && entries.length - missing.length >= 2 ? "warn" : "fail";
  return { status, detail: `missing: ${missing.join(", ")}${found ? ` · ${found}` : ""}` };
}

const feedbackLoops: Check = (ctx) =>
  perUnit("agentic", "Feedback loops", ctx.supportedUnits, loopVerdict, {
    weight: 3,
    fix: "Declare runnable commands for lint, typecheck, test and format (package scripts, Makefile/justfile targets or task runner). Agents verify their own work by running them; without them they guess.",
  });

const prTemplate: Check = ({ repo }) => {
  const found = repo.files.some(
    (f) =>
      /^\.github\/(?:pull_request_template\.md|PULL_REQUEST_TEMPLATE)/i.test(f) ||
      f.startsWith(".gitlab/merge_request_templates/"),
  );
  return result("agentic", "PR template", found ? "pass" : "fail", found ? "found" : "not found", {
    weight: 1,
    fix: "Add .github/pull_request_template.md so agent-made PRs explain scope, impact and testing in a consistent format.",
  });
};

const mcpConfig: Check = ({ repo }) => {
  const file = ["mcp.json", ".mcp.json", ".cursor/mcp.json", ".vscode/mcp.json"].find((f) => repo.hasFile(f));
  return result("agentic", "MCP configuration", file ? "pass" : "warn", file ?? "not found", {
    weight: 1,
    fix: "Commit an MCP config (.mcp.json) with the servers your team relies on (docs, design, issue tracker) so agents get the same context in every checkout.",
  });
};

export const agenticStep = stepOf("Checking agentic documentation", [
  readme,
  contribution,
  agentsMd,
  foundations,
  design,
  feedbackLoops,
  prTemplate,
  mcpConfig,
]);
