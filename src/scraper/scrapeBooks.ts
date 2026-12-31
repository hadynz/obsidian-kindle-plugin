import type { Root } from 'cheerio';
import { get } from 'svelte/store';

import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import type { AmazonAccountRegion, Book } from '~/models';
import { settingsStore } from '~/store';
import { hash } from '~/utils';

import { checkNextPage, cursor, notebookPage, requireNotebook } from './notebook';

// Leave unrecognized dates invalid so the next sync retries these books.
export const parseToDateString = (kindleDate: string, region: AmazonAccountRegion): Date => {
  const date = kindleDate.trim().replace(/\s+/g, ' ');
  if (region === 'japan') {
    const japaneseDate = /^\d{4}年\d{1,2}月\d{1,2}日/.exec(date);
    if (japaneseDate) return window.moment(japaneseDate[0], 'YYYY年M月D日', 'ja').toDate();
  }

  // The weekday can be absent. Loose parsing can turn a missing month into January.
  const withoutWeekday = date.replace(/^[^ ,]+,? (?=[^\d ,]+ \d)/, '');
  const formats = ['MMMM D, YYYY', 'MMMM DD, YYYY', 'MMM D, YYYY', 'MMM DD, YYYY'];
  if (region === 'france') {
    const french = window.moment(withoutWeekday, formats, 'fr', true);
    if (french.isValid()) return french.toDate();
  }
  return window.moment(withoutWeekday, formats, 'en', true).toDate();
};

export const parseAuthor = (scrapedAuthor: string): string => {
  return scrapedAuthor.replace(/.*: /, '')?.trim();
};

export const parseImageUrl = (scrapedImageUrl: string): string => {
  return scrapedImageUrl?.replace(/\._SY\d+\./, '._SX1024.')?.trim();
};

export const parseBooks = ($: Root): Book[] => {
  const region = currentAmazonRegion();
  const domainURL = `https://${region.hostname}`;
  const booksEl = $('.kp-notebook-library-each-book').toArray();

  return booksEl.map((bookEl): Book => {
    const asin = $(bookEl).attr('id');
    requireNotebook(!!asin && /^[A-Za-z0-9_-]{1,64}$/.test(asin));
    const title = $('h2.kp-notebook-searchable', bookEl).text()?.trim() || asin;

    const scrapedLastAnnotatedDate = $('[id^="kp-notebook-annotated-date"]', bookEl).val();
    const date = scrapedLastAnnotatedDate
      ? parseToDateString(scrapedLastAnnotatedDate, get(settingsStore).amazonRegion)
      : undefined;
    const scrapedAuthor = $('p.kp-notebook-searchable', bookEl).text();
    const scrapedImageUrl = $('.kp-notebook-cover-image', bookEl).attr('src');

    return {
      id: hash(title),
      asin,
      title,
      author: parseAuthor(scrapedAuthor),
      url: `${domainURL}/dp/${asin}`,
      imageUrl: parseImageUrl(scrapedImageUrl),
      lastAnnotatedDate: date && !isNaN(date.getTime()) ? date : undefined,
    };
  });
};

const scrapeBooks = async (onBook?: (book: Book, page: number) => void): Promise<Book[]> => {
  const region = currentAmazonRegion();
  ee.emit('syncLog', `Loading Kindle notebook from ${region.hostname}…`);
  const books = new Map<string, Book>();
  const seen = new Set<string>();
  let token = '';
  do {
    const dom = await notebookPage(token ? '?library=list&token=' + token : '');
    const page = parseBooks(dom);
    const number = seen.size + 1;
    token = cursor(dom, 'library-next-page-start');
    requireNotebook(page.length > 0 || (!token && seen.size === 0));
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
