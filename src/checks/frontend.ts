import { result } from "../core/result.ts";
import { stepOf, type Check, type Step } from "../core/types.ts";
import { depsPresent } from "../project/context.ts";
import { basename } from "../repository/paths.ts";
import { scanColors } from "./colors.ts";
import { findDoc } from "./docs.ts";

const MIN_TOKENS = 5;

const designSystem: Check = ({ repo, units }) => {
  const shadcn = repo.files.find((f) => basename(f) === "components.json");
  const dir = repo.dirs.find((d) => /^(?:ui|design-system|design-tokens|primitives)$/i.test(basename(d)));
  const pkg = units.find((u) => u.dir !== "." && /(?:^|[/-])(?:ui|design-system)$/.test(u.name ?? ""));
  const evidence = [shadcn && `${shadcn} (shadcn)`, dir, pkg?.name && `package ${pkg.name}`].filter(Boolean).join(", ");
  return result(
    "frontend",
    "Design system",
    evidence ? "pass" : "fail",
    evidence || "no ui/design-system module found",
    {
      weight: 3,
      fix: "Extract reusable UI into a design-system module (e.g. components/ui or packages/ui) so agents reuse components instead of re-creating them per screen.",
    },
  );
};

const colorTokens: Check = ({ repo }) => {
  const scan = scanColors(repo);
  const hasTokens = scan.customProperties >= MIN_TOKENS || scan.tokenFiles.length > 0;
  const top = scan.offenders
    .slice(0, 3)
    .map((o) => `${o.file} (${o.uses})`)
    .join(", ");
  const options = {
    weight: 3,
    fix: "Replace palette colors (e.g. bg-blue-500, text-[#fff]) with semantic tokens (bg-primary, text-muted) defined once in your theme. Agents then pick intent, not raw values.",
  };

  if (hasTokens && !scan.paletteUses) {
    return result(
      "frontend",
      "Color tokens",
      "pass",
      `${scan.customProperties} CSS custom properties, no palette classes`,
      options,
    );
  }
  if (hasTokens)
    return result(
      "frontend",
      "Color tokens",
      "warn",
      `tokens defined, but ${scan.paletteUses} palette usages: ${top}`,
      options,
    );
  if (scan.paletteUses)
    return result("frontend", "Color tokens", "fail", `no tokens; ${scan.paletteUses} palette usages: ${top}`, options);
  return result("frontend", "Color tokens", "warn", "no color system detected", options);
};

const storybook: Check = ({ repo, deps }) => {
  const installed =
    repo.dirs.some((d) => basename(d) === ".storybook") ||
    [...deps].some((d) => d === "storybook" || d.startsWith("@storybook/"));
  const stories = repo.files.filter((f) => /\.stories\.(?:[cm]?[jt]sx?|mdx|svelte|vue)$/.test(f)).length;
  const status = installed && stories ? "pass" : installed ? "warn" : "fail";
  return result("frontend", "Storybook", status, installed ? `${stories} stories` : "not installed", {
    weight: 2,
    fix: installed
      ? "Write stories for every design-system component. Stories are the living catalogue agents read to learn component APIs and states."
      : "Add Storybook and document each component with stories. It gives agents a browsable source of truth for component APIs and states.",
  });
};

const chromatic: Check = ({ repo, deps }) => {
  const found =
    deps.has("chromatic") ||
    repo.files.some((f) => basename(f) === "chromatic.config.json") ||
    /chromatic/i.test(repo.ciConfig);
  return result("frontend", "Chromatic", found ? "pass" : "fail", found ? "configured" : "not found", {
    weight: 1,
    fix: "Add Chromatic visual regression tests in CI so UI changes made by agents are reviewed visually before merge.",
  });
};

const A11Y_LINT = [
  "eslint-plugin-jsx-a11y",
  "eslint-config-next",
  "eslint-plugin-vuejs-accessibility",
  "eslint-plugin-svelte",
  "@angular-eslint/template-parser",
];
const A11Y_RUNTIME = [
  "@storybook/addon-a11y",
  "axe-core",
  "@axe-core/react",
  "@axe-core/playwright",
  "jest-axe",
  "vitest-axe",
  "cypress-axe",
  "pa11y",
];

const accessibility: Check = (ctx) => {
  const evidence = [
    ...depsPresent(ctx, A11Y_LINT).map((d) => `lint: ${d}`),
    ...depsPresent(ctx, A11Y_RUNTIME).map((d) => `runtime: ${d}`),
    findDoc(ctx.repo, ["accessibility.md"]),
  ].filter((e): e is string => Boolean(e));
  const status = evidence.length >= 2 ? "pass" : evidence.length ? "warn" : "fail";
  return result("frontend", "Accessibility rules", status, evidence.join(", ") || "none", {
    weight: 2,
    fix: "Enforce accessibility with a lint plugin (jsx-a11y or equivalent), automated axe checks (Storybook a11y addon or axe in tests) and an ACCESSIBILITY.md agents must follow.",
  });
};

const frontendChecks = stepOf("Auditing frontend foundations", [
  designSystem,
  colorTokens,
  storybook,
  chromatic,
  accessibility,
]);

export const frontendStep: Step = {
  ...frontendChecks,
  run: (ctx, options) =>
    ctx.hasFrontend
      ? frontendChecks.run(ctx, options)
      : [result("frontend", "Frontend checks", "skip", "no frontend framework detected")],
};
