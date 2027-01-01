import type { Book } from '@hadynz/kindle-clippings';
import { ParsedBlock } from '@hadynz/kindle-clippings/dist/blocks/ParsedBlock';

import type { BookHighlight, Highlight } from '~/models';
import { hash } from '~/utils';
import { orderByLocation } from '~/utils/highlightIdentity';

import { groupClippings } from './groupClippings';
import { normalizeHeader } from './headers';

// Kindle can wrap a book title onto several lines. The metadata is the first
// dashed header line, and all lines after it belong to the clipping body.
const parseEntry = (lines: string[]): ParsedBlock => {
  let metadataIndex = 1;
  while (lines[metadataIndex] === '') metadataIndex++;
  const firstCandidate = metadataIndex;
  while (lines[metadataIndex] && !lines[metadataIndex].startsWith('-')) {
    // Preserve the parser's support for a metadata line without a leading dash.
    if (metadataIndex === firstCandidate && lines[metadataIndex].includes('|')) break;
    metadataIndex++;
  }
  const metadata = normalizeHeader(lines[metadataIndex] ?? '');

  const block = new ParsedBlock({
    titleLine: lines.slice(0, metadataIndex).filter(Boolean).join(' '),
    metadataLine: metadata,
    contentLines: lines
      .slice(metadataIndex + 1)
      .filter(Boolean)
      .join('\n'),
  });
  // The upstream parser guesses 'page' for authorless books, even when
  // the device explicitly labels the position as a Kindle location.
  if (!block.location && block.page && /\blocation\b/i.test(metadata.split('|')[0])) {
    block.location = block.page;
    block.page = undefined;
  }
  if (block.type !== 'BOOKMARK' && !block.content) throw new Error('Empty clipping body');
  return block;
};

const toBookHighlight = (book: Book): BookHighlight => {
  return {
    book: {
      id: hash(book.title),
      title: book.title,
      author: book.author ?? '',
    },
    highlights: orderByLocation(book.annotations, (entry) => entry.location?.from)
      .filter(
        (entry) =>
          entry.type === 'HIGHLIGHT' || entry.type === 'UNKNOWN' || entry.type === 'NOTE'
      )
      .map(
        (entry): Highlight => ({
          id: hash(entry.content),
          text: entry.content,
          note: entry.note,
          location: entry.location?.display,
          page: entry.page?.display,
          createdDate: entry.createdDate,
        })
      ),
  };
};

export function* parseBooks(
  content: string,
  onWarning: (message: string) => void = console.warn,
  onBook?: (item: BookHighlight, line: number) => void
): Generator<void, BookHighlight[]> {
  const rows: ParsedBlock[] = [];
  const lines = new WeakMap<ParsedBlock | Book, number>();
  const skipped: number[] = [];
  let entry: string[] = [];
  let firstLine = 1;

  const finishEntry = () => {
    if (!entry.length) return;
    try {
      const row = parseEntry(entry);
      lines.set(row, firstLine);
      rows.push(row);
    } catch {
      skipped.push(firstLine);
    }
    entry = [];
  };

  for (const [index, rawLine] of content.split(/\r\n|[\r\n]/).entries()) {
    if (index > 0 && index % 500 === 0) yield;
    const line = rawLine.trim();
    if (/^={10,}$/.test(line)) {
      finishEntry();
    } else if (line || entry.length) {
      if (!entry.length) firstLine = index + 1;
      entry.push(line);
    }
  }
  finishEntry();

  if (skipped.length) {
    const lines = skipped.slice(0, 10).join(', ') + (skipped.length > 10 ? ', …' : '');
    const message = `Skipped ${skipped.length} unreadable My Clippings ${
      skipped.length === 1 ? 'entry' : 'entries'
    } starting at ${skipped.length === 1 ? 'line' : 'lines'} ${lines}.`;
    if (!rows.length) throw new Error(message);
    onWarning(message);
  }
  function sourceLine(row: ParsedBlock | Book): number {
    const line = lines.get(row);
    if (line === undefined) throw new Error('Missing source line for a clipping.');
    return line;
  }
  return groupClippings(rows, (book, first) => lines.set(book, sourceLine(first))).map(
    (book) => {
      const item = toBookHighlight(book);
      onBook?.(item, sourceLine(book));
      return item;
    }
  );
}
