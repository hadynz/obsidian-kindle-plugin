import type { Book } from '~/models';

// A title checksum is only useful alongside the title itself.
export const legacyKey = (book: Book): string =>
  JSON.stringify([String(book.id), book.title?.toLowerCase()]);

// null means there are multiple candidates. Never pick one by vault order.
function record<T>(map: Map<string, T | null>, key: string, item: T): void {
  map.set(key, map.has(key) ? null : item);
}

export class BookIndex<T> {
  private byAsin = new Map<string, T | null>();
  private legacy = new Map<string, T | null>();
  private allTitles = new Map<string, T | null>();

  constructor(items: T[], bookOf: (item: T) => Book, remote: Book[] = []) {
    for (const item of items) {
      const book = bookOf(item);
      if (book.asin) record(this.byAsin, book.asin, item);
      if (book.id == null || !book.title) continue;
      const key = legacyKey(book);
      if (!book.asin) record(this.legacy, key, item);
      record(this.allTitles, key, item);
    }

    // Two Amazon editions cannot both claim the same ASIN-less note.
    const editions = new Map<string, string>();
    for (const book of remote) {
      const key = legacyKey(book);
      if (!this.legacy.has(key)) continue;
      if (editions.has(key) && editions.get(key) !== book.asin) this.legacy.set(key, null);
      editions.set(key, book.asin);
    }
  }

  find(book: Book): T | null | undefined {
    if (!book.asin) return this.allTitles.get(legacyKey(book));
    if (this.byAsin.has(book.asin)) return this.byAsin.get(book.asin);
    return this.legacy.get(legacyKey(book));
  }
}
