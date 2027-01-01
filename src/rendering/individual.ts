import type { Book, Highlight, HighlightFilename } from '~/models';
import { getRenderers } from '~/rendering';
import { withoutParentheses } from '~/rendering/appearance';
import type { HighlightRenderer } from '~/rendering/renderer';
import { sanitizeForObsidian } from '~/rendering/renderer/fileNameRenderer';
import type { ImportSettings } from '~/sync/importSettings';
import { writeFrontmatter } from '~/utils/frontmatter';
import { startLocation } from '~/utils/highlightIdentity';

export const highlightsBase = 'Book highlights.base';

export function baseEmbed(folder: string): string {
  const prefix = folder && folder !== '/' ? folder + '/' : '';
  return '![[' + prefix + highlightsBase + ']]';
}

export function highlightStem(
  h: Highlight,
  title: string,
  filename: HighlightFilename,
  cleanup: boolean
): string {
  const location = startLocation(h.location);
  const page = startLocation(h.page ?? undefined);
  const label = location ? 'Loc. ' + location : page ? 'Page ' + page : 'Highlight';
  if (filename === 'location') return label;
  // Keep room for a location, collision suffix and extension even for long titles.
  const short = Array.from(sanitizeForObsidian(cleanup ? withoutParentheses(title) : title))
    .slice(0, 44)
    .join('')
    .trim();
  return (short.replace(/^\.+/, '').trim() || 'Book') + ' ' + (location || label);
}

export function bookLink(path: string): string {
  return '[[' + path.replace(/\.md$/i, '') + ']]';
}

export function individualRenderer(
  settings: Pick<
    ImportSettings,
    'appearance' | 'fileNameTemplate' | 'fileTemplate' | 'highlightTemplate'
  >
): HighlightRenderer {
  return getRenderers({
    ...settings,
    appearance: { ...settings.appearance, separator: 'Space' },
    includeBlockIds: false,
  }).highlightRenderer;
}

export function renderIndividual(
  book: Book,
  path: string,
  h: Highlight,
  renderer: HighlightRenderer
): string {
  const link = bookLink(path);
  const passage = (h.text || h.note || '').replace(/\s+/g, ' ').trim();
  const location = startLocation(h.location);
  const body = renderer.render(h, book).trim();
  const label = sanitizeForObsidian(book.title) || 'Book';
  const backlink = link.slice(0, -2) + '|' + label + ']]';
  return writeFrontmatter(backlink + '\n\n' + body + '\n\n## My thoughts\n\n', {
    'kindle-highlightId': h.id,
    book: link,
    author: book.author || '',
    passage,
    location: location ? Number(location) : null,
    ...(h.page ? { page: h.page } : {}),
    tags: [],
  });
}
