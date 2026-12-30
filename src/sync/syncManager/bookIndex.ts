import type { Book } from '~/models';

// Keep the on-disk IDs and block references. A title checksum alone cannot
// identify an Amazon book. Legacy notes without an ASIN need the title too.
const legacyKey = (book: Book) => JSON.stringify([String(book.id), book.title?.toLowerCase()]);

export class BookIndex<T> {
  private byAsin = new Map<string, T>();
  private legacy = new Map<string, T>();
  private allTitles = new Map<string, T>();

  private ambiguous = new Set<string>();

  constructor(items: T[], bookOf: (item: T) => Book, remote: Book[] = []) {
    // Two editions must never share the same legacy note.
    const editions = new Map<string, string>();
    for (const book of remote) {
      const key = legacyKey(book);
      if (editions.has(key) && editions.get(key) !== book.asin) this.ambiguous.add(key);
      editions.set(key, book.asin);
    }
    for (const item of items) {
      const book = bookOf(item);
      const key = legacyKey(book);
      if (book.asin) {
        if (!this.byAsin.has(book.asin)) this.byAsin.set(book.asin, item);
      } else if (!this.legacy.has(key)) {
        this.legacy.set(key, item);
      }
      if (!this.allTitles.has(key)) this.allTitles.set(key, item);
    }
  }

  find(book: Book): T | undefined {
    if (!book.asin) return this.allTitles.get(legacyKey(book));
    const key = legacyKey(book);
    return (
      this.byAsin.get(book.asin) ??
      (this.ambiguous.has(key) ? undefined : this.legacy.get(key))
    );
  }
}
