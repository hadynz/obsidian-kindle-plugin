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

export const titleKey = (book: Book): string =>
  typography(book.title).replace(/ \(kindle edition\)$/, '');

// Preserve middle names and multi-author credits.
export const authorKey = (author?: string): string =>
  typography(author).replace(/^([^\s,;]+), ([^\s,;]+)$/, '$2 $1');

export const sourceKey = (book: Book): string =>
  book.asin ? 'asin:' + book.asin : JSON.stringify([legacyKey(book), authorKey(book.author)]);
