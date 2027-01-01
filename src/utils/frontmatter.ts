import { parseYaml, stringifyYaml } from 'obsidian';

type Frontmatter = Record<string, unknown>;

// Keep the existing JSON conversion for dates and nested properties. Missing
// Kindle values must not overwrite a reader's existing frontmatter.
function sanitize(properties: Frontmatter): Frontmatter {
  const json = JSON.stringify(properties, (_key, value: unknown) =>
    value === null ? undefined : value
  );
  return JSON.parse(json) as Frontmatter;
}

// Only parse the opening YAML block. Keep the rest of the note byte for byte,
// even when the body begins with another Markdown rule.
export function splitFrontmatter(text: string): { yaml: string; content: string } | undefined {
  const start = /^\uFEFF?---[ \t]*\r?\n/.exec(text);
  if (!start) return;
  const end = /\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!end) return;
  return {
    yaml: text.slice(start[0].length, end.index + 1),
    content: text.slice(end.index + end[0].length),
  };
}

export function readFrontmatter(text: string): { data: Frontmatter; content: string } {
  const block = splitFrontmatter(text);
  if (!block) return { data: {}, content: text };
  const data: unknown = parseYaml(block.yaml) ?? {};
  // A template can start with a horizontal rule followed by ordinary prose.
  if (typeof data !== 'object' || Array.isArray(data)) return { data: {}, content: text };
  return { data: data as Frontmatter, content: block.content };
}

export function writeFrontmatter(content: string, data: Frontmatter): string {
  // stringifyYaml includes the final newline. Trimming it would also strip
  // significant line breaks from a final block scalar with the |+ indicator.
  return `---\n${stringifyYaml(data)}---\n${content}`;
}

export const mergeFrontmatter = (
  textWithFrontMatter: string,
  newFrontMatter: Frontmatter
): string => {
  const { data, content } = readFrontmatter(textWithFrontMatter);
  return writeFrontmatter(content, { ...data, ...sanitize(newFrontMatter) });
};
