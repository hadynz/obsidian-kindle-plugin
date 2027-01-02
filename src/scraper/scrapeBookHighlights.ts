import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import { english } from '~/languages/english';
import { german } from '~/languages/german';
import type { PositionLabels } from '~/languages/notebook';
import { polish } from '~/languages/polish';
import { Book, Highlight, highlightColors } from '~/models';
import { br2ln, hash } from '~/utils';

import {
  BookExportLimitError,
  checkNextPage,
  cursor,
  notebookPage,
  requireNotebook,
} from './notebook';

export const mapTextToColor = (highlightClasses = ''): Highlight['color'] => {
  const classes = highlightClasses.split(/\s+/);
  return (
    highlightColors.find((color) => classes.includes('kp-notebook-highlight-' + color)) ?? null
  );
};

const labels: PositionLabels[] = [english, german, polish];
const pageLabel = new RegExp(
  '^(?:' +
    labels.map((l) => l.page).join('|') +
    ")(?:\\s*:\\s*|\\s+)(\\d[\\d.,'\\s–-]*|[ivxlcdm]+)$",
  'i'
);
const locationLabel = new RegExp(
  '^(?:' + labels.map((l) => l.location).join('|') + ')\\b',
  'i'
);

// A header can include both "Page 14" and "Location 133". The hidden
// location remains the source for Kindle links and annotation identity.
function annotationPage(header: string, location?: string): string | null {
  const fields = header.split(/[|·>]/).map((field) => field.trim());
  for (const field of fields) {
    const page = pageLabel.exec(field);
    if (page) return page[1].trim() || null;
  }
  // Preserve the existing fallback for other notebook languages, without
  // mistaking a location label or the colon in a chapter title for a page.
  const last = fields[fields.length - 1];
  if (locationLabel.test(last) || !last.includes(':')) return null;
  const label = last.slice(last.lastIndexOf(':') + 1).trim();
  if (/^[\d.,'\s]+$/.test(label) && label.replace(/\D/g, '') === location) return null;
  return label || null;
}

function parseHighlights(dom: Document) {
  const rowSelector = '.a-row.a-spacing-base';
  const rows = dom.querySelectorAll(rowSelector);
  // A changed row wrapper must not silently drop one annotation from an otherwise valid page.
  const fields = dom.querySelectorAll(
    '#highlight, #note, #annotationNoteHeader, #kp-annotation-location, .kp-notebook-highlight-empty-text'
  );
  fields.forEach((field) => requireNotebook(!!field.closest(rowSelector)));
  const limited = dom.querySelector(
    '.kp-notebook-highlight-hidden, .kp-notebook-highlight-truncated'
  );
  if (limited) {
    const location = limited
      .closest(rowSelector)
      ?.querySelector('#kp-annotation-location')
      ?.getAttribute('value');
    throw new BookExportLimitError(location ?? undefined);
  }

  // Amazon repeats the same field IDs in every row. Scope every lookup to its row.
  return Array.from(rows, (row) => {
    const header =
      row.querySelector('#annotationNoteHeader')?.textContent?.replace(/\u00a0/g, ' ') ?? '';
    const location =
      row.querySelector('#kp-annotation-location')?.getAttribute('value') ?? undefined;
    const color = mapTextToColor(row.querySelector('.kp-notebook-highlight')?.className);
    const text = row.querySelector('#highlight')?.textContent?.trim() ?? '';
    // Keep the existing encoding and line breaks used to identify standalone notes.
    const comment = row.querySelector('#note');
    const note = comment ? br2ln(comment.innerHTML) : null;
    const unavailable =
      !text && !!row.querySelector('.kp-notebook-highlight-empty-text, #highlight img');
    requireNotebook(!!text || !!note?.trim() || unavailable);
    const highlight: Highlight = {
      id: hash(text),
      text,
      color,
      location,
      page: annotationPage(header, location),
      note,
    };
    return { highlight, unavailable };
  });
}

const scrapeBookHighlights = async (
  book: Book,
  isCancelled?: () => boolean,
  onSkipped?: (count: number) => void,
  region = currentAmazonRegion()
): Promise<Highlight[]> => {
  if (!book.asin) throw new Error('Missing Amazon book identifier.');
  const results: Highlight[] = [];
  const seen = new Set<string>();
  let token = '';
  let state = '';
  let skipped = 0;
  do {
    if (isCancelled?.()) return [];
    ee.emit('syncLog', `Reading highlights from page ${seen.size + 1}…`);
    const dom = await notebookPage(
      `?asin=${encodeURIComponent(book.asin)}&contentLimitState=${state}&token=${token}`,
      region
    );
    token = cursor(dom, 'annotations-next-page-start');
    state = cursor(dom, 'content-limit-state');
    checkNextPage(token, seen);
    for (const { highlight, unavailable } of parseHighlights(dom)) {
      if (unavailable) skipped++;
      if (highlight.text || highlight.note?.trim()) results.push(highlight);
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
