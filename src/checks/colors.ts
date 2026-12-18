import type { Repository } from "../repository/repository.ts";
import { basename, compareNames } from "../repository/paths.ts";

export interface ColorScan {
  /** CSS custom properties defined in stylesheets (design tokens). */
  customProperties: number;
  tokenFiles: string[];
  /** Raw palette utilities like bg-blue-500 or text-[#fff]. */
  paletteUses: number;
  offenders: { file: string; uses: number }[];
}

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html)$/;
const STYLE_FILE = /\.(?:css|scss|sass|less|pcss)$/;
const MAX_BYTES = 512 * 1024;

const PALETTE_CLASS = new RegExp(
  String.raw`\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide|placeholder|shadow|accent|caret|decoration)-` +
    String.raw`(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-` +
    String.raw`(?:50|[1-9]00|950)\b|-\[#[0-9a-fA-F]{3,8}\]`,
  "g",
);
const CUSTOM_PROPERTY = /(?:^|[\s;{])--[\w-]+\s*:/g;
// Block comments, and line comments only after whitespace so "https://" survives.
const COMMENTS = /\/\*[\s\S]*?\*\/|(?:^|\s)\/\/.*$/gm;
const TOKEN_FILE = /(?:^|[./-])tokens?\.(?:json|[cm]?[jt]s)$|style-dictionary/;

export function scanColors(repo: Repository): ColorScan {
  let customProperties = 0;
  let paletteUses = 0;
  const offenders: ColorScan["offenders"] = [];

  for (const file of repo.files) {
    const isStyle = STYLE_FILE.test(file);
    if (!isStyle && (!SOURCE_FILE.test(file) || file.endsWith(".d.ts"))) continue;
    const text = repo.read(file);
    if (text.length > MAX_BYTES) continue;
    if (isStyle) customProperties += text.match(CUSTOM_PROPERTY)?.length ?? 0;
    const uses = text.replace(COMMENTS, "").match(PALETTE_CLASS)?.length ?? 0;
    if (uses) {
      paletteUses += uses;
      offenders.push({ file, uses });
    }
  }

  offenders.sort((a, b) => b.uses - a.uses || compareNames(a.file, b.file));
  return {
    customProperties,
    tokenFiles: repo.files.filter((f) => TOKEN_FILE.test(basename(f))),
    paletteUses,
    offenders,
  };
}
