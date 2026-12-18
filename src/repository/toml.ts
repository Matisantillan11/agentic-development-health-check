// shortcut: line-based TOML reader (section headers, quoted strings, keys), not a full parser.
// Enough for pyproject/Cargo/Pipfile dependency and tool tables; swap for a real parser if a check needs values.

/** Section name → raw body. The implicit top-level section is "". */
export function tomlSections(text: string): Map<string, string> {
  const sections = new Map<string, string[]>([["", []]]);
  let current: string[] = sections.get("") ?? [];
  for (const line of text.split("\n")) {
    // Section names never contain "]", so the name group cannot overlap the surrounding \s* (no ReDoS).
    // eslint-disable-next-line security/detect-unsafe-regex -- linear: anchored, only \s* can backtrack
    const header = /^\s*\[\[?([^\]]+)\]\]?\s*(?:#.*)?$/.exec(line);
    if (header?.[1]) {
      const name = header[1].trim().replace(/["']/g, "");
      current = sections.get(name) ?? [];
      sections.set(name, current);
    } else {
      current.push(line);
    }
  }
  return new Map([...sections].map(([name, lines]) => [name, lines.join("\n")]));
}

/** Values of `key = [ ... ]`, respecting quotes so extras like "uvicorn[standard]" do not end the array. */
export function tomlArray(text: string, key: string): string[] {
  const start = new RegExp(`^\\s*${key}\\s*=\\s*\\[`, "m").exec(text);
  if (start?.index === undefined) return [];
  const values: string[] = [];
  let quote: string | null = null;
  let buffer = "";
  for (const ch of text.slice(start.index + start[0].length)) {
    if (quote) {
      if (ch === quote) {
        values.push(buffer);
        buffer = "";
        quote = null;
      } else {
        buffer += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "]") {
      break;
    }
  }
  return values;
}

export const quotedStrings = (text: string): string[] =>
  [...text.matchAll(/["']([^"'\n]+)["']/g)].flatMap((m) => (m[1] ? [m[1]] : []));

export const tableKeys = (text: string): string[] =>
  [...text.matchAll(/^\s*["']?([A-Za-z0-9][\w.-]*)["']?\s*=/gm)].flatMap((m) => (m[1] ? [m[1]] : []));

/** `key = "value"` inside a section body. */
export const tomlString = (text: string, key: string): string | null =>
  new RegExp(`^\\s*${key}\\s*=\\s*["']([^"']+)["']`, "m").exec(text)?.[1] ?? null;
