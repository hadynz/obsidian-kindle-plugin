import type { Root } from 'cheerio';

import { ee } from '~/eventEmitter';
import type { Book, Highlight } from '~/models';
import { br2ln, hash } from '~/utils';

import { checkNextPage, cursor, notebookPage, requireNotebook } from './notebook';

export const mapTextToColor = (highlightClasses: string): Highlight['color'] => {
  const matches = /\bkp-notebook-highlight-(yellow|pink|orange|blue)\b/.exec(highlightClasses);
  return matches ? (matches[1] as Highlight['color']) : null;
};

const parseHighlights = ($: Root): Highlight[] => {
  const rowSelector = '.a-row.a-spacing-base';
  const highlightsEl = $(rowSelector).toArray();
  // A changed row wrapper must not silently drop one annotation from an otherwise valid page.
  const fields = $(
    '#highlight, #note, #annotationNoteHeader, #kp-annotation-location, .kp-notebook-highlight-empty-text'
  );
  for (const field of fields.toArray()) {
    requireNotebook($(field).closest(rowSelector).length > 0);
  }
  const limited = $('.kp-notebook-highlight-hidden, .kp-notebook-highlight-truncated').first();
  const location = limited.closest(rowSelector).find('#kp-annotation-location').val();
  requireNotebook(
    !limited.length,
    "a highlight exceeds Amazon's export limit.",
    location ? ` (Location ${location})` : ''
  );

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
  isCancelled?: () => boolean,
  onSkipped?: () => void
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
    const highlights = parseHighlights(dom);
    requireNotebook(highlights.length > 0 || (!token && seen.size === 0));
    checkNextPage(token, seen);
    for (const highlight of highlights) {
      if (highlight.text || highlight.note) results.push(highlight);
      else skipped++;
    }
  } while (token);

  ee.emit('syncLog', `Highlights and notes found: ${results.length}`);
  if (skipped) {
    onSkipped?.();
    ee.emit(
      'syncLog',
      `Skipped ${skipped} ${
        skipped === 1 ? 'highlight' : 'highlights'
      } Amazon could not display`
    );
  }
  return results;
};

export default scrapeBookHighlights;
