import { Book, groupToBooks, readMyClippingsFile } from '@hadynz/kindle-clippings';

// The library drops notes with no corresponding highlight and overwrites
// earlier notes on the same passage. Pair once, keeping the rest individually.
export function groupClippings(rows: ReturnType<typeof readMyClippingsFile>): Book[] {
  // The library deduplicates by starting location even when it is undefined.
  // Handle page-only entries separately so repeats on other pages survive.
  const books = groupToBooks(
    rows.filter((row) => row.type !== 'NOTE' && row.location?.from != null)
  );
  const byTitle = new Map(books.map((book) => [book.title, book]));
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.content || row.type === 'BOOKMARK') continue;
    if (row.type !== 'NOTE' && row.location?.from != null) continue;
    const key = JSON.stringify([
      row.title,
      row.type,
      row.location?.from,
      row.page?.from,
      row.content,
    ]);
    if (seen.has(key)) continue;
    seen.add(key);

    let book = byTitle.get(row.title);
    if (!book) {
      book = { title: row.title, author: row.authors, annotations: [] };
      byTitle.set(row.title, book);
      books.push(book);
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
  return books;
}
