import type { Root } from 'cheerio';
import moment from 'moment';
import { get } from 'svelte/store';

import { currentAmazonRegion } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import type { AmazonAccountRegion, Book } from '~/models';
import { settingsStore } from '~/store';
import { hash } from '~/utils';

import { checkNextPage, cursor, notebookPage, requireNotebook } from './notebook';

/**
 * Amazon dates in the Kindle notebook looks like "Sunday October 24, 2021"
 * This method will parse this string and return a valid Date object
 */
export const parseToDateString = (kindleDate: string, region: AmazonAccountRegion): Date => {
  switch (region) {
    case 'japan': {
      const amazonDateString = kindleDate.substring(0, kindleDate.indexOf(' '));
      return moment(amazonDateString, 'YYYY MM DD', 'ja').toDate();
    }
    case 'france': {
      return moment(kindleDate, 'MMMM D, YYYY', 'fr').toDate();
    }
    default: {
      const amazonDateString = kindleDate.substr(kindleDate.indexOf(' ') + 1);
      return moment(amazonDateString, 'MMM DD, YYYY').toDate();
    }
  }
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

const scrapeBooks = async (): Promise<Book[]> => {
  const region = currentAmazonRegion();
  ee.emit('syncLog', `Loading Kindle notebook from ${region.hostname}…`);
  const books = new Map<string, Book>();
  const seen = new Set<string>();
  let token = '';
  do {
    const dom = await notebookPage(token ? '?library=list&token=' + token : '');
    const page = parseBooks(dom);
    token = cursor(dom, 'library-next-page-start');
    requireNotebook(page.length > 0 || (!token && seen.size === 0));
    checkNextPage(token, seen);
    for (const book of page) {
      if (!books.has(book.asin)) books.set(book.asin, book);
    }
    ee.emit('syncLog', `Found ${books.size} books in the Kindle notebook…`);
  } while (token);
  return [...books.values()];
};

export default scrapeBooks;
