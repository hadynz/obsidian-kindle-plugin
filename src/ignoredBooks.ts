// Titles are matched literally. A blank entry never ignores the library.
export function ignoredTitle(patterns: readonly string[] = []): (title: string) => boolean {
  const terms = patterns.map((term) => term.trim().toLowerCase()).filter(Boolean);
  return (title) => {
    const normalized = title.toLowerCase();
    return terms.some((term) => normalized.includes(term));
  };
}
