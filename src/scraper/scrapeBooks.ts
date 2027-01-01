import { AmazonRegions, currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import type { AmazonAccountRegion, Book } from '~/models';
import { hash } from '~/utils';

import { checkNextPage, cursor, notebookPage, requireNotebook } from './notebook';

type AmazonBook = Book & { asin: string };

export const parseToDateString = (date: string, key: AmazonAccountRegion): Date =>
  AmazonRegions[key].notebookDate(date);

export const parseAuthor = (scrapedAuthor: string): string => {
  return scrapedAuthor.replace(/.*: /, '')?.trim();
};

export const parseImageUrl = (scrapedImageUrl?: string): string | undefined => {
  return scrapedImageUrl?.replace(/\._SY\d+\./, '._SX1024.')?.trim();
};

export const parseBooks = (dom: Document, region = currentAmazonRegion()): AmazonBook[] => {
  const booksEl = dom.querySelectorAll('.kp-notebook-library-each-book');

  return Array.from(booksEl, (bookEl): AmazonBook => {
    const asin = bookEl.id;
    requireNotebook(!!asin && /^[A-Za-z0-9_-]{1,64}$/.test(asin));
    const title =
      bookEl.querySelector('h2.kp-notebook-searchable')?.textContent?.trim() || asin;

    const scrapedLastAnnotatedDate = bookEl
      .querySelector('[id^="kp-notebook-annotated-date"]')
      ?.getAttribute('value');
    const date = scrapedLastAnnotatedDate
      ? region.notebookDate(scrapedLastAnnotatedDate)
      : undefined;
    const scrapedAuthor = bookEl.querySelector('p.kp-notebook-searchable')?.textContent ?? '';
    const scrapedImageUrl =
      bookEl.querySelector('.kp-notebook-cover-image')?.getAttribute('src') ?? undefined;

    return {
      id: hash(title),
      asin,
      title,
      author: parseAuthor(scrapedAuthor),
      url: region.productUrl(asin),
      imageUrl: parseImageUrl(scrapedImageUrl),
      lastAnnotatedDate: date && !isNaN(date.getTime()) ? date : undefined,
    };
  });
};

const scrapeBooks = async (
  onBook?: (book: AmazonBook, page: number) => void,
  region = currentAmazonRegion()
): Promise<AmazonBook[]> => {
  ee.emit('syncLog', `Loading Kindle notebook from ${region.hostname}…`);
  const books = new Map<string, AmazonBook>();
  const seen = new Set<string>();
  let token = '';
  do {
    const dom = await notebookPage(token ? '?library=list&token=' + token : '', region);
    const page = parseBooks(dom, region);
    const number = seen.size + 1;
    token = cursor(dom, 'library-next-page-start');
    // Amazon can return several empty list fragments, including the last
    // one. Only the initial full page needs books to claim a continuation.
    if (number === 1 && token) requireNotebook(page.length > 0);
    checkNextPage(token, seen);
    for (const book of page) {
      if (books.has(book.asin)) continue;
      books.set(book.asin, book);
      onBook?.(book, number);
    }
    ee.emit('syncLog', `Found ${books.size} books in the Kindle notebook…`);
  } while (token);
  return [...books.values()];
};

export default scrapeBooks;
