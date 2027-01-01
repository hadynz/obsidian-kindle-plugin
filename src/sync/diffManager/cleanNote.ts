import type { Book, Highlight } from '~/models';
import { getRenderers } from '~/rendering';
import type { ImportSettings } from '~/sync/importSettings';
import { readFrontmatter } from '~/utils';
import { orderByLocation, startLocation, withBlockIds } from '~/utils/highlightIdentity';

// Local tracking stores IDs in file order, including passages appended by older
// versions. Only move text when we can reproduce the entire previous body.
export function orderCleanNote(
  original: string,
  book: Book,
  tracked: Set<string>,
  incoming: Highlight[],
  settings: ImportSettings
): { content: string; ids: string[] } | undefined {
  const rows = withBlockIds(incoming);
  const byId = new Map(rows.map((h) => [h.id, h]));
  const previous: Highlight[] = [];
  for (const id of tracked) {
    const row = byId.get(id);
    if (!row) return;
    previous.push(row);
  }

  const position = (h: Highlight) => Number(startLocation(h.location));
  if (rows.some((h) => !Number.isSafeInteger(position(h)))) return;
  const ordered = orderByLocation(rows, position);
  // The usual case is reading forwards. Avoid rendering the whole book then.
  if (
    !settings.fileTemplate &&
    !settings.appearance.legacyNote &&
    previous.every((row, i) => row === ordered[i]) &&
    ordered.every((row, i) => row === rows[i])
  )
    return;

  const { fileRenderer, highlightRenderer } = getRenderers({
    ...settings,
    includeBlockIds: false,
  });
  const body = readFrontmatter(original).content;
  const rendered = new Map<string, string>();
  let prefix: string;
  let suffix: string;
  try {
    for (const h of previous) rendered.set(h.id, highlightRenderer.render(h, book));
    // Locate the template slot, never a passage that might also occur in the title.
    const slot = '\u0000kindleHighlights\u0000';
    const layout = fileRenderer.renderWithHighlights({ book, highlights: previous }, slot);
    const parts = readFrontmatter(layout).content.split(slot);
    if (parts.length !== 2) return;
    [prefix, suffix] = parts;
    const block = [...rendered.values()].join('\n');
    if (!block.trim() || prefix + block + suffix !== body) return;
  } catch {
    // An old passage may no longer render with the current custom template.
    return;
  }

  const next = ordered
    .map((h) => rendered.get(h.id) ?? highlightRenderer.render(h, book))
    .join('\n');
  const properties = original.slice(0, original.length - body.length);
  return {
    content: properties + prefix + next + suffix,
    ids: ordered.map((h) => h.id),
  };
}
