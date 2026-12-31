import type { Book } from '~/models';

// A title checksum is only useful alongside the title itself.
export const legacyKey = (book: Book): string =>
  JSON.stringify([String(book.id), book.title?.toLowerCase()]);

const typography = (value?: string): string =>
  (value ?? '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑–—]/g, '-');

const titleKey = (book: Book): string =>
  typography(book.title).replace(/ \(kindle edition\)$/, '');

// Preserve middle names and multi-author credits.
export const authorKey = (author?: string): string =>
  typography(author).replace(/^([^\s,;]+), ([^\s,;]+)$/, '$2 $1');

export const sourceKey = (book: Book): string =>
  book.asin ? 'asin:' + book.asin : JSON.stringify([legacyKey(book), authorKey(book.author)]);

// These looser comparisons can only nominate a note for review. A prefix
// alone (Dune / Dune Messiah) is not a subtitle.
const words = (value: string) => value.replace(/[\p{P}\s]+/gu, ' ').trim();
function hasSubtitle(value: string, title: string): boolean {
  // A series marker can precede the actual subtitle.
  for (const separator of value.matchAll(/[:：]| - /gu)) {
    if (words(value.slice(0, separator.index)) === title) return true;
  }
  return false;
}

function related(a: string, b: string): boolean {
  const left = words(a);
  const right = words(b);
  return (
    !!left && !!right && (left === right || hasSubtitle(a, right) || hasSubtitle(b, left))
  );
}

export type BookMatch<T> =
  | { kind: 'matched'; item: T; remembered?: boolean }
  | { kind: 'review'; reason: 'ambiguous' | 'title'; candidates: T[] }
  | { kind: 'new' };

function record<T>(map: Map<string, T[]>, key: string, item: T) {
  const items = map.get(key);
  if (items) items.push(item);
  else map.set(key, [item]);
}

function unique<T>(items: T[]): BookMatch<T> {
  return items.length === 1
    ? { kind: 'matched', item: items[0] }
    : { kind: 'review', reason: 'ambiguous', candidates: items };
}

export class BookIndex<T> {
  private preferences = new Map<string, BookMatch<T>>();

  prefer(source: string, selected: T | undefined, alternatives: T[]): void {
    this.preferences.set(
      source,
      selected
        ? { kind: 'matched', item: selected, remembered: true }
        : { kind: 'review', reason: 'ambiguous', candidates: alternatives }
    );
    if (selected && source.startsWith('asin:') && !this.bookOf(selected).asin)
      this.promoted.add(selected);
  }

  private promoted = new Set<T>();
  private byAsin = new Map<string, T[]>();
  private byTitle = new Map<string, T[]>();
  private byAuthor = new Map<string, T[]>();
  private incoming = new Map<string, Set<string>>();

  constructor(items: T[], private bookOf: (item: T) => Book, remote: Book[] = []) {
    for (const item of items) {
      const book = bookOf(item);
      if (book.asin) record(this.byAsin, book.asin, item);
      if (!book.title) continue;
      record(this.byTitle, titleKey(book), item);
      const author = authorKey(book.author);
      if (author) record(this.byAuthor, author, item);
    }
    // Include ignored books and other editions outside a targeted retry.
    for (const book of remote) {
      const key = titleKey(book);
      const sources = this.incoming.get(key) ?? new Set<string>();
      sources.add(sourceKey(book));
      this.incoming.set(key, sources);
    }
  }

  // An Amazon update can give a device note an ASIN during this very run.
  // Keep it out of later comparisons against other Amazon editions.
  promotedToAmazon(item: T, asin: string): void {
    this.promoted.add(item);
    this.byAsin.set(asin, [item]);
  }

  // Only inspect notes from the other source by the same known author.
  // In particular, two different ASINs are never suggestions for each other.
  sameAuthorAcrossSources(book: Book): T[] {
    const items = this.byAuthor.get(authorKey(book.author)) ?? [];
    return items.filter(
      (item) => !this.promoted.has(item) && !!this.bookOf(item).asin !== !!book.asin
    );
  }

  match(book: Book): BookMatch<T> {
    const preference = this.preferences.get(sourceKey(book));
    if (preference) return preference;
    const asin = book.asin && this.byAsin.get(book.asin);
    if (asin) return unique(asin);

    const key = titleKey(book);
    const items = this.byTitle.get(key) ?? [];
    const author = authorKey(book.author);
    const cross = items.filter(
      (item) => !this.promoted.has(item) && !!this.bookOf(item).asin !== !!book.asin
    );
    const multiple = this.incoming.get(key)?.size > 1;
    if (cross.length) {
      if (items.length > 1 || multiple || this.bookOf(cross[0]).id == null) {
        return { kind: 'review', reason: 'ambiguous', candidates: book.asin ? cross : items };
      }
      const existing = this.bookOf(cross[0]);
      const other = authorKey(existing.author);
      if (book.title.toLowerCase() === existing.title.toLowerCase()) {
        if (legacyKey(book) === legacyKey(existing) && (!author || !other || author === other))
          return unique(cross);
        return { kind: 'review', reason: 'ambiguous', candidates: cross };
      }
      if (author && author === other) return unique(cross);
      if (!author || !other) return { kind: 'review', reason: 'ambiguous', candidates: cross };
    }

    if (!book.asin) {
      const sameTitle = items.filter((item) => {
        const other = this.bookOf(item);
        return !other.asin && legacyKey(other) === legacyKey(book);
      });
      const compatible = sameTitle.filter((item) => {
        const other = authorKey(this.bookOf(item).author);
        return !author || !other || author === other;
      });
      if (compatible.length) {
        if (
          multiple &&
          (!author || compatible.some((item) => !authorKey(this.bookOf(item).author)))
        ) {
          return { kind: 'review', reason: 'ambiguous', candidates: compatible };
        }
        return unique(compatible);
      }
    }

    const candidates = this.sameAuthorAcrossSources(book).filter((item) =>
      related(key, titleKey(this.bookOf(item)))
    );
    return candidates.length
      ? { kind: 'review', reason: 'title', candidates }
      : { kind: 'new' };
  }

  // The sync planner treats a review as unresolved even if a previous
  // Amazon check recorded an empty notebook.
  find(book: Book): T | null | undefined {
    const result = this.match(book);
    return result.kind === 'matched'
      ? result.item
      : result.kind === 'review'
      ? null
      : undefined;
  }
}
