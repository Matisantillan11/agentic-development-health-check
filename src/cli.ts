#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { audit } from "./core/audit.ts";
import { createConsoleReporter } from "./report/console.ts";

const USAGE = `Usage: agentic-development-health-check [path] [options]

Deterministic health audit focused on agentic-development-first projects.

Options:
  --build          Run each unit's build script to measure build time and bundle size
  --json           Print the report as JSON (no step-by-step output)
  -v, --version    Show the version
  -h, --help       Show this help`;

function readVersion(): string {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

function parse() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        build: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    console.error(`❌ ${(error as Error).message}\n\n${USAGE}`);
    process.exit(2);
  }
}

function main(): void {
  const { values, positionals } = parse();
  if (values.help) {
    console.log(USAGE);
    return;
  }
  if (values.version) {
    console.log(readVersion());
    return;
  }

  const root = path.resolve(positionals[0] ?? ".");
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`❌ Not a directory: ${root}`);
    process.exit(1);
  }

  const options = { build: values.build };
  if (values.json) {
    console.log(JSON.stringify(audit(root, { options }), null, 2));
    return;
  }

  const reporter = createConsoleReporter({ color: process.stdout.isTTY && !process.env.NO_COLOR });
  reporter.header(root);
  reporter.summary(audit(root, { options, onEvent: reporter.onEvent }));
}

main();
