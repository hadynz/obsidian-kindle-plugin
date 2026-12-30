import type { Root } from 'cheerio';

import { ee } from '~/eventEmitter';
import type { Book, Highlight } from '~/models';
import { br2ln, hash } from '~/utils';

import { cursor, notebookPage, requireNotebook } from './notebook';

export const mapTextToColor = (highlightClasses: string): Highlight['color'] => {
  const matches = /\bkp-notebook-highlight-(yellow|pink|orange|blue)\b/.exec(highlightClasses);
  return matches ? (matches[1] as Highlight['color']) : null;
};

const parseHighlights = ($: Root): Highlight[] => {
  const highlightsEl = $('.a-row.a-spacing-base').toArray();

  return highlightsEl.map((highlightEl): Highlight => {
    const header = $('#annotationNoteHeader', highlightEl)
      .text()
      .replace(/\u00a0/g, ' ');
    const label = header.includes(':') ? header.slice(header.lastIndexOf(':') + 1).trim() : '';
    const location = $('#kp-annotation-location', highlightEl).val();
    const isLocation = /^[\d.,'\s]+$/.test(label) && label.replace(/\D/g, '') === location;

    const highlightClasses = $('.kp-notebook-highlight', highlightEl).attr('class');
    const color = mapTextToColor(highlightClasses);

    const text = $('#highlight', highlightEl).text()?.trim();
    const note = br2ln($('#note', highlightEl).html());
    const unavailable = $('.kp-notebook-highlight-empty-text', highlightEl).length > 0;
    requireNotebook(!!text || !!note || unavailable);
    requireNotebook(
      !$('.kp-notebook-highlight-hidden, .kp-notebook-highlight-truncated', highlightEl).length
    );
    return {
      id: hash(text),
      text,
      color,
      location,
      page: isLocation ? null : label || null,
      note,
    };
  });
};

const scrapeBookHighlights = async (
  book: Book,
  isCancelled?: () => boolean
): Promise<Highlight[]> => {
  const results: Highlight[] = [];
  const seen = new Set<string>();
  let token = '';
  let state = '';
  let skipped = 0;
  do {
    if (isCancelled?.()) return [];
    ee.emit('syncLog', `Reading highlights from page ${seen.size + 1}…`);
    const dom = await notebookPage(
      `?asin=${encodeURIComponent(book.asin)}&contentLimitState=${state}&token=${token}`
    );
    token = cursor(dom, 'annotations-next-page-start');
    state = cursor(dom, 'content-limit-state');
    requireNotebook(!seen.has(token));
    seen.add(token);
    const highlights = parseHighlights(dom);
    for (const highlight of highlights) {
      if (highlight.text || highlight.note) results.push(highlight);
      else skipped++;
    }
  } while (token);

  ee.emit('syncLog', `Highlights and notes found: ${results.length}`);
  if (skipped)
    ee.emit(
      'syncLog',
      `Skipped ${skipped} ${
        skipped === 1 ? 'highlight' : 'highlights'
      } Amazon could not display`
    );
  return results;
};

export default scrapeBookHighlights;
