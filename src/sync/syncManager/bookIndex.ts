import type { Book } from '~/models';

// A title checksum is only useful alongside the title itself.
export const legacyKey = (book: Book): string =>
  JSON.stringify([String(book.id), book.title?.toLowerCase()]);

// Fold typography only. Subtitles, series numbers and edition names matter.
const typography = (value = ''): string =>
  value
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑–—]/g, '-');

const titleKey = (book: Book): string =>
  typography(book.title).replace(/ \(kindle edition\)$/, '');

// Clippings commonly lists a single author as "Doe, Jo". Preserve all
// names and punctuation for more complex author lists.
const authorKey = (book: Book): string =>
  typography(book.author).replace(/^([^\s,;]+), ([^\s,;]+)$/, '$2 $1');

// null means there are multiple candidates. Never pick one by vault order.
function record<T>(map: Map<string, T | null>, key: string, item: T): void {
  map.set(key, map.has(key) ? null : item);
}

export class BookIndex<T> {
  private byAsin = new Map<string, T | null>();
  private legacy = new Map<string, T | null>();
  private amazonTitles = new Map<string, T | null>();
  private legacyTitles = new Map<string, T | null>();
  private ambiguous = new Set<string>();

  constructor(items: T[], private bookOf: (item: T) => Book, remote: Book[] = []) {
    for (const item of items) {
      const book = bookOf(item);
      if (book.asin) record(this.byAsin, book.asin, item);
      if (book.id == null || !book.title) continue;
      if (!book.asin) record(this.legacy, legacyKey(book), item);
      record(book.asin ? this.amazonTitles : this.legacyTitles, titleKey(book), item);
    }

    // No two editions (or two distinct Clippings titles) may claim one note.
    const editions = new Map<string, string>();
    for (const book of remote) {
      const key = titleKey(book);
      const edition = book.asin || legacyKey(book);
      if (editions.has(key) && editions.get(key) !== edition) this.ambiguous.add(key);
      editions.set(key, edition);
    }
  }

  find(book: Book): T | null | undefined {
    if (book.asin && this.byAsin.has(book.asin)) return this.byAsin.get(book.asin);

    const key = titleKey(book);
    const candidate = (book.asin ? this.legacyTitles : this.amazonTitles).get(key);
    if (candidate === undefined) {
      // Within a single source, retain strict ASIN or legacy identity.
      return book.asin ? undefined : this.legacy.get(legacyKey(book));
    }
    if (
      candidate === null ||
      this.ambiguous.has(key) ||
      (this.amazonTitles.has(key) && this.legacyTitles.has(key))
    )
      return null;

    const existing = this.bookOf(candidate);
    const author = authorKey(book);
    const other = authorKey(existing);
    if (book.title.toLowerCase() === existing.title.toLowerCase()) {
      // Keep requiring the original ID for exact titles, even on older
      // notes without author metadata. Never overwrite a conflicting author.
      if (legacyKey(book) !== legacyKey(existing)) return undefined;
      return author && other && author !== other ? null : candidate;
    }

    // Only bridge different spellings with corroborating authors.
    return key && author && author === other ? candidate : undefined;
  }
}
