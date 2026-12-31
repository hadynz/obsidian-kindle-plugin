import { Book, groupToBooks, readMyClippingsFile } from '@hadynz/kindle-clippings';

import { authorKey } from '../syncManager/bookIndex';

type Rows = ReturnType<typeof readMyClippingsFile>;

// The upstream parser groups by title alone, even when de-duplicating
// ranges. Partition before it sees the rows, including standalone notes.
export function groupClippings(
  rows: Rows,
  onGroup?: (book: Book, first: Rows[number]) => void
): Book[] {
  const groups = new Map<string, Rows>();
  for (const row of rows) {
    const key = JSON.stringify([row.title, authorKey(row.authors)]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.values()).flatMap((group) => {
    const books = groupBook(group);
    for (const book of books) onGroup?.(book, group[0]);
    return books;
  });
}

// The library drops notes with no corresponding highlight and overwrites
// earlier notes on the same passage. Pair once, keeping the rest individually.
function groupBook(rows: Rows): Book[] {
  // The library deduplicates by starting location even when it is undefined.
  // Handle page-only entries separately so repeats on other pages survive.
  let [book] = groupToBooks(
    rows.filter((row) => row.type !== 'NOTE' && row.location?.from != null)
  );
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.content || row.type === 'BOOKMARK') continue;
    if (row.type !== 'NOTE' && row.location?.from != null) continue;
    const key = JSON.stringify([row.type, row.location?.from, row.page?.from, row.content]);
    if (seen.has(key)) continue;
    seen.add(key);

    if (!book) {
      book = { title: row.title, author: row.authors, annotations: [] };
    }
    if (row.type !== 'NOTE') {
      book.annotations.push({
        type: row.type,
        content: row.content,
        page: row.page,
        createdDate: row.dateOfCreation,
      });
      continue;
    }
    const start = row.location?.from;
    const candidates = book.annotations.filter(
      (entry) =>
        (entry.type === 'HIGHLIGHT' || entry.type === 'UNKNOWN') &&
        start != null &&
        entry.location?.from <= start &&
        start <= entry.location?.to
    );
    if (candidates.length === 1 && !candidates[0].note) {
      candidates[0].note = row.content;
    } else {
      book.annotations.push({
        type: 'NOTE',
        content: '',
        note: row.content,
        location: row.location,
        page: row.page,
        createdDate: row.dateOfCreation,
      });
    }
  }
  return book ? [book] : [];
}
