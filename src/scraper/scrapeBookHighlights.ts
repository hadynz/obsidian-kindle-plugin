import type { Root } from 'cheerio';

import { ee } from '~/eventEmitter';
import type { Book, Highlight } from '~/models';
import { br2ln, hash } from '~/utils';

import {
  BookExportLimitError,
  checkNextPage,
  cursor,
  notebookPage,
  requireNotebook,
} from './notebook';

export const mapTextToColor = (highlightClasses: string): Highlight['color'] => {
  const matches = /\bkp-notebook-highlight-(yellow|pink|orange|blue)\b/.exec(highlightClasses);
  return matches ? (matches[1] as Highlight['color']) : null;
};

// A header can include both "Page 14" and "Location 133". The hidden
// location remains the source for Kindle links and annotation identity.
function annotationPage(header: string, location: string): string | null {
  const fields = header.split(/[|·>]/).map((field) => field.trim());
  for (const field of fields) {
    const page = /^(?:Page|Seite)(?:\s*:\s*|\s+)(\d[\d.,'\s–-]*|[ivxlcdm]+)$/i.exec(field);
    if (page) return page[1].trim() || null;
  }
  // Preserve the existing fallback for other notebook languages, without
  // mistaking a location label or the colon in a chapter title for a page.
  const last = fields[fields.length - 1];
  if (/^(?:Location|Position)\b/i.test(last) || !last.includes(':')) return null;
  const label = last.slice(last.lastIndexOf(':') + 1).trim();
  if (/^[\d.,'\s]+$/.test(label) && label.replace(/\D/g, '') === location) return null;
  return label || null;
}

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
  if (limited.length) {
    const location = limited.closest(rowSelector).find('#kp-annotation-location').val();
    throw new BookExportLimitError(location);
  }

  return highlightsEl.map((highlightEl): Highlight => {
    const header = $('#annotationNoteHeader', highlightEl)
      .text()
      .replace(/\u00a0/g, ' ');
    const location = $('#kp-annotation-location', highlightEl).val();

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
      page: annotationPage(header, location),
      note,
    };
  });
};

const scrapeBookHighlights = async (
  book: Book,
  isCancelled?: () => boolean,
  onSkipped?: (count: number) => void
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
    checkNextPage(token, seen);
    const highlights = parseHighlights(dom);
    requireNotebook(highlights.length > 0 || (!token && seen.size === 0));
    for (const highlight of highlights) {
      if (highlight.text || highlight.note) results.push(highlight);
      else skipped++;
    }
  } while (token);

  ee.emit('syncLog', `Highlights and notes found: ${results.length}`);
  if (skipped) {
    onSkipped?.(skipped);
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
