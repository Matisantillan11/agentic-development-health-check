import { evidenceOf, perUnit, result } from "../core/result.ts";
import { stepOf, type Check } from "../core/types.ts";
import { depsPresent, unitsOrRoot } from "../project/context.ts";
import { ancestors, basename, join } from "../repository/paths.ts";
import { findDoc } from "./docs.ts";

// eslint-disable-next-line security/detect-unsafe-regex -- linear: one optional group, no nested quantifiers
const ENV_FILE = /(?:^|\/)\.env(?:\.[\w.-]+)?$/;
const ENV_TEMPLATE = /\.(?:example|sample|template|dist|defaults)$/;
const KEY_FILE = /\.(?:pem|p12|pfx|key)$|(?:^|\/)id_(?:rsa|ed25519|ecdsa)$/;
// eslint-disable-next-line security/detect-unsafe-regex -- linear: anchored, no nested quantifiers
const IGNORES_ENV = /^\/?(?:\*\*\/)?\.env(?:\*|\..*)?$/;
const CI_SCANNERS =
  /codeql|snyk|semgrep|trivy|gitleaks|trufflehog|osv-scanner|bandit|pip-audit|govulncheck|cargo audit|(?:npm|pnpm|yarn) audit/i;
const RUFF_SECURITY = /(?:extend-)?select\s*=\s*\[[^\]]*["'](?:S|ALL)["']/;

const securityDoc: Check = ({ repo }) => {
  const file = findDoc(repo, ["security.md"]);
  return result("security", "SECURITY.md", file ? "pass" : "fail", file ?? "not found", {
    weight: 2,
    fix: "Add SECURITY.md with the disclosure policy plus the security rules agents must follow (input validation, secrets, auth, dependencies).",
  });
};

const noCommittedSecrets: Check = ({ repo }) => {
  if (!repo.trackedFiles) return result("security", "No committed secrets", "skip", "not a git repository");
  const leaked = repo.trackedFiles.filter((f) => (ENV_FILE.test(f) && !ENV_TEMPLATE.test(f)) || KEY_FILE.test(f));
  return result(
    "security",
    "No committed secrets",
    leaked.length ? "fail" : "pass",
    leaked.length ? `tracked: ${leaked.slice(0, 5).join(", ")}` : "no .env or key files tracked",
    {
      weight: 3,
      fix: "Remove tracked .env/key files from git (and rotate those secrets). Commit a .env.example instead.",
    },
  );
};

// Git applies every .gitignore from the repo root down to the file's directory.
const envIgnored: Check = (ctx) => {
  const coveringIgnore = (dir: string) =>
    ancestors(dir)
      .map((d) => join(d, ".gitignore"))
      .find((file) =>
        ctx.repo
          .read(file)
          .split("\n")
          .some((line) => IGNORES_ENV.test(line.trim())),
      );
  const verdict = (unit: { dir: string }) => {
    const file = coveringIgnore(unit.dir);
    return evidenceOf(file && `${file} covers .env`, "no .gitignore covers .env");
  };
  return perUnit("security", ".env ignored", unitsOrRoot(ctx), verdict, {
    weight: 2,
    fix: "Add .env* to .gitignore (keep !.env.example) so neither humans nor agents can commit secrets by accident.",
  });
};

const lockfiles: Check = ({ supportedUnits }) =>
  perUnit("security", "Lockfile", supportedUnits, (unit) => evidenceOf(unit.lockfile, "no lockfile"), {
    weight: 2,
    fix: "Commit a lockfile per project so every install (human, agent or CI) resolves the exact same dependency tree.",
  });

const dependencyUpdates: Check = ({ repo }) => {
  const file = repo.files.find((f) =>
    /^(?:\.github\/dependabot\.ya?ml|renovate\.json5?|\.renovaterc(?:\.json)?|\.github\/renovate\.json5?)$/.test(f),
  );
  return result("security", "Dependency updates", file ? "pass" : "warn", file ?? "no Dependabot/Renovate config", {
    weight: 1,
    fix: "Enable Dependabot or Renovate to keep dependencies patched automatically.",
  });
};

const securityRules: Check = (ctx) => {
  const { repo, codeUnits } = ctx;
  const ruff = codeUnits.some(
    (u) => u.ecosystem.id === "python" && RUFF_SECURITY.test(repo.read(join(u.dir, "pyproject.toml"))),
  );
  const gosec = repo.files.some(
    (f) => /^\.golangci\.(?:ya?ml|toml|json)$/.test(basename(f)) && repo.read(f).includes("gosec"),
  );
  const evidence = [
    ...depsPresent(ctx, [
      "eslint-plugin-security",
      "eslint-plugin-no-unsanitized",
      "@microsoft/eslint-plugin-sdl",
      "bandit",
      "brakeman",
      "roave/security-advisories",
    ]),
    ruff && "ruff S rules",
    gosec && "gosec",
    CI_SCANNERS.test(repo.ciConfig) && "CI security scan",
  ].filter(Boolean);
  return result(
    "security",
    "Security rules",
    evidence.length ? "pass" : "warn",
    evidence.join(", ") || "no security lint or CI scan",
    {
      weight: 1,
      fix: "Add security lint rules (eslint-plugin-security, ruff S/bandit, gosec) and a CI scan (CodeQL, Semgrep, gitleaks) to catch insecure code agents might generate.",
    },
  );
};

export const securityStep = stepOf("Checking security posture", [
  securityDoc,
  noCommittedSecrets,
  envIgnored,
  lockfiles,
  dependencyUpdates,
  securityRules,
]);
