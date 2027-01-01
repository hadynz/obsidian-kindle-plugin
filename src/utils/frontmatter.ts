import matter from 'gray-matter';

type Frontmatter = Record<string, unknown>;

// Keep the existing JSON conversion for dates and nested properties. Missing
// Kindle values must not overwrite a reader's existing frontmatter.
function sanitize(properties: Frontmatter): Frontmatter {
  const json = JSON.stringify(properties, (_key, value: unknown) =>
    value === null ? undefined : value
  );
  return JSON.parse(json) as Frontmatter;
}

// Only an opening YAML delimiter introduces Obsidian properties. Passing
// options also disables gray-matter's cache of complete notes.
export function readFrontmatter(text: string): { data: Frontmatter; content: string } {
  if (!/^\uFEFF?---[ \t]*\r?\n/.test(text)) return { data: {}, content: text };
  const end = /\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!end) return { data: {}, content: text };
  const { data } = matter(text.slice(0, end.index + 4), {});
  // A template can start with a horizontal rule followed by ordinary prose.
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return { data: {}, content: text };
  return { data, content: text.slice(end.index + end[0].length) };
}

export function writeFrontmatter(content: string, data: Frontmatter): string {
  // The string overload parses the body a second time. A leading Markdown
  // rule would turn the reader's next paragraph into properties.
  const result = matter.stringify({ content }, data, {});
  // gray-matter always adds a final newline, even to an empty body.
  return content.endsWith('\n') ? result : result.slice(0, -1);
}

export const mergeFrontmatter = (
  textWithFrontMatter: string,
  newFrontMatter: Frontmatter
): string => {
  const { data, content } = readFrontmatter(textWithFrontMatter);
  return writeFrontmatter(content, { ...data, ...sanitize(newFrontMatter) });
};
