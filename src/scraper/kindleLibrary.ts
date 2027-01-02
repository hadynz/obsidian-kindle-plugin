import { ee } from '~/eventEmitter';
import type { AmazonAccount } from '~/models';
import { hash } from '~/utils';

import { checkNextPage, kindleResponse } from './notebook';
import type { AmazonBook } from './scrapeBooks';

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parsePage(text: string, region: AmazonAccount) {
  const page: unknown = JSON.parse(text);
  if (!object(page) || !Array.isArray(page.itemsList))
    throw new Error('Invalid Kindle library page.');
  const token = page.paginationToken ?? '';
  if (typeof token !== 'string' || token.length > 4096)
    throw new Error('Invalid Kindle library cursor.');
  const books: AmazonBook[] = [];
  for (const item of page.itemsList as unknown[]) {
    if (!object(item) || typeof item.resourceType !== 'string')
      throw new Error('Invalid Kindle library entry.');
    if (item.resourceType !== 'EBOOK') continue;
    const { asin, title, authors } = item;
    if (
      typeof asin !== 'string' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(asin) ||
      typeof title !== 'string' ||
      !title.trim() ||
      (authors != null &&
        (!Array.isArray(authors) || !authors.every((a: unknown) => typeof a === 'string')))
    )
      throw new Error('Invalid Kindle ebook details.');
    books.push({
      asin,
      id: hash(title.trim()),
      title: title.trim(),
      author: Array.isArray(authors) ? authors.join(', ') : '',
      url: region.productUrl(asin),
      amazonSource: 'library',
    });
  }
  return { books, token };
}

// In recency order Amazon can repeat books and omit others between pages.
// Library cursors are raw JSON strings, unlike the pre-escaped Notebook tokens.
export async function kindleLibrary(
  region: AmazonAccount,
  cancelled: () => boolean
): Promise<Map<string, AmazonBook>> {
  const books = new Map<string, AmazonBook>();
  const seen = new Set<string>();
  let token = '';
  do {
    const query = new URLSearchParams({
      libraryType: 'BOOKS',
      sortType: 'acquisition_desc',
      querySize: '50',
      query: '',
    });
    if (token) query.set('paginationToken', token);
    const text = await kindleResponse(
      region.kindleReaderUrl + '/kindle-library/search?' + query.toString()
    );
    if (cancelled()) break;
    const page = parsePage(text, region);
    token = page.token;
    checkNextPage(token, seen);
    for (const book of page.books) books.set(book.asin, book);
    ee.emit('syncLog', `Found ${books.size} ebooks in the Kindle library…`);
  } while (token);
  return books;
}
