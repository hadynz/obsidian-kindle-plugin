import { AmazonAccount, currentAmazonRegion } from '~/amazonRegion';
import type { Book, BookMetadata } from '~/models';

import { loadRemoteDom } from './loadRemoteDom';

type AmazonDetailsList = {
  [key: string]: string;
};

const parseDetailsList = (dom: Document): Omit<BookMetadata, 'authorUrl'> => {
  const items = dom.querySelectorAll(
    '#detailBullets_feature_div .detail-bullet-list:first-child li span.a-list-item'
  );
  const result: AmazonDetailsList = {};
  items.forEach((item) => {
    const key = item
      .querySelector('span:first-child')
      ?.textContent?.replace(/[\n\r]+/g, '')
      .replace(/[^\w\s]/g, '')
      .trim();
    if (key) result[key] = item.querySelector('span:nth-child(2)')?.textContent ?? '';
  });

  return {
    isbn: result['Page numbers source ISBN'],
    pages: result['Print length'],
    publicationDate: result['Publication date'],
    publisher: result['Publisher'],
  };
};

const parseIsbn = (dom: Document): string => {
  const popover = dom
    .querySelector('#rich_product_information ol.a-carousel span[data-action=a-popover]')
    ?.getAttribute('data-a-popover');
  if (popover) {
    try {
      const data = JSON.parse(popover) as { inlineContent?: unknown };
      if (typeof data?.inlineContent === 'string') {
        const isbn = /\bISBN\s+(\w+)/.exec(data.inlineContent);
        if (isbn) return isbn[1];
      }
    } catch {
      // Malformed optional metadata. Try the print edition instead.
    }
  }
  return (
    dom
      .querySelector('#printEditionIsbn_feature_div .a-row:first-child span:nth-child(2)')
      ?.textContent?.trim() ?? ''
  );
};

const parseAuthorUrl = (dom: Document, region: AmazonAccount): string => {
  const domainURL = `https://${region.hostname}`;
  const href = dom
    .querySelector('a.a-size-base.a-link-normal.a-text-normal')
    ?.getAttribute('href');
  return href ? `${domainURL}/${href}` : domainURL;
};

export const parseBookMetadata = (
  dom: Document,
  region = currentAmazonRegion()
): BookMetadata => {
  const metadata = parseDetailsList(dom);

  return {
    ...metadata,
    ...(metadata.isbn === undefined ? { isbn: parseIsbn(dom) } : {}),
    authorUrl: parseAuthorUrl(dom, region),
  };
};

const scrapeBookMetadata = async (
  book: Book,
  region = currentAmazonRegion()
): Promise<BookMetadata> => {
  if (!book.asin) throw new Error('Missing Amazon book identifier.');
  const dom = await loadRemoteDom(region.productUrl(book.asin), 1000);
  return parseBookMetadata(dom, region);
};

export default scrapeBookMetadata;
