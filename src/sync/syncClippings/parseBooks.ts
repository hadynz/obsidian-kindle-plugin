import type { Book } from '@hadynz/kindle-clippings';
import { ParsedBlock } from '@hadynz/kindle-clippings/dist/blocks/ParsedBlock';
import fs from 'fs';

import type { BookHighlight, Highlight } from '~/models';
import { hash } from '~/utils';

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
  // Leave unlocated records in their original slots. Sorting only comparable
  // positions keeps location 100 after 20 and preserves ties in file order.
  const located = book.annotations
    .filter((entry) => entry.location?.from != null)
    .sort((a, b) => a.location.from - b.location.from);
  let next = 0;
  return {
    book: {
      id: hash(book.title),
      title: book.title,
      author: book.author,
    },
    highlights: book.annotations
      .map((entry) => (entry.location?.from != null ? located[next++] : entry))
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

export const parseBooks = (
  file: string,
  onWarning: (message: string) => void = console.warn,
  onBook?: (item: BookHighlight, line: number) => void
): BookHighlight[] => {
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

  const content = fs.readFileSync(file, 'utf8');
  for (const [index, rawLine] of content.split(/\r\n|[\r\n]/).entries()) {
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
  return groupClippings(rows, (book, first) => lines.set(book, lines.get(first))).map(
    (book) => {
      const item = toBookHighlight(book);
      onBook?.(item, lines.get(book));
      return item;
    }
  );
};
