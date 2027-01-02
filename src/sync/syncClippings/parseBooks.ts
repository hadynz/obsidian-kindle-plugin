import { Book, Clipping, parseClipping } from '@hadynz/kindle-clippings';

import type { BookHighlight, Highlight } from '~/models';
import { hash } from '~/utils';
import { orderByLocation } from '~/utils/highlightIdentity';

import { groupClippings } from './groupClippings';

// Kindle can wrap a book title onto several lines. The metadata is the first
// dashed header line, and all lines after it belong to the clipping body.
const parseEntry = (lines: string[]): Clipping => {
  let metadataIndex = 1;
  while (lines[metadataIndex] === '') metadataIndex++;
  const firstCandidate = metadataIndex;
  while (lines[metadataIndex] && !lines[metadataIndex].startsWith('-')) {
    // Preserve the parser's support for a metadata line without a leading dash.
    if (metadataIndex === firstCandidate && lines[metadataIndex].includes('|')) break;
    metadataIndex++;
  }

  const block = parseClipping({
    titleLine: lines.slice(0, metadataIndex).filter(Boolean).join(' '),
    metadataLine: lines[metadataIndex] ?? '',
    contentLines: lines
      .slice(metadataIndex + 1)
      .filter(Boolean)
      .join('\n'),
  });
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
  const rows: Clipping[] = [];
  const lines = new WeakMap<Clipping | Book, number>();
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
  function sourceLine(row: Clipping | Book): number {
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
