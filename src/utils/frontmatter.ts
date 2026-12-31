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

export const mergeFrontmatter = (
  textWithFrontMatter: string,
  newFrontMatter: Frontmatter
): string => {
  const { data, content } = matter(textWithFrontMatter);
  return matter.stringify(content, { ...data, ...sanitize(newFrontMatter) });
};
