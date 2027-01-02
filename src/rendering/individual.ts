import type { Book, Highlight, HighlightFilename } from '~/models';
import { getRenderers, resolveTemplates } from '~/rendering';
import { withoutParentheses } from '~/rendering/appearance';
import { sanitizeForObsidian } from '~/rendering/renderer/fileNameRenderer';
import type { Settings, TemplateKey } from '~/store/settingsStore';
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
  settings: Pick<Settings, TemplateKey | 'appearance'>
): (book: Book, path: string, highlight: Highlight) => string {
  const template = resolveTemplates(settings).individualTemplate;
  const { highlightRenderer } = getRenderers({
    ...settings,
    appearance: { ...settings.appearance, separator: 'Space' },
    includeBlockIds: false,
  });
  return (book: Book, path: string, h: Highlight): string => {
    const link = bookLink(path);
    const passage = (h.text || h.note || '').replace(/\s+/g, ' ').trim();
    const location = startLocation(h.location);
    const label = sanitizeForObsidian(book.title) || 'Book';
    const backlink = link.slice(0, -2) + '|' + label + ']]';
    const body = highlightRenderer.renderNote(template, backlink, h, book);
    return writeFrontmatter(body, {
      'kindle-highlightId': h.id,
      book: link,
      author: book.author || '',
      passage,
      location: location ? Number(location) : null,
      ...(h.page ? { page: h.page } : {}),
      tags: [],
    });
  };
}
