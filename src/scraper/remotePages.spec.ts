/** @jest-environment jsdom */
import { parseHtml } from './parseHtml';
import { parseBookMetadata } from './scrapeBookMetadata';
import { parseSignoutLink } from './scrapeLogoutUrl';

jest.mock('electron', () => ({ remote: {} }));

const product = (data: string) => `
  <div id="rich_product_information"><ol class="a-carousel">
    <span data-action="a-popover" data-a-popover='${data}'></span>
  </ol></div>
  <div id="printEditionIsbn_feature_div"><div class="a-row">
    <span>ISBN</span><span> 1111111111 </span>
  </div></div>`;

it('reads product details and prefers the ISBN in the details list', () => {
  const item = (key: string, value: string) =>
    `<li><span class="a-list-item"><span>${key}:</span><span>${value}</span></span></li>`;
  const doc = parseHtml(`<div id="detailBullets_feature_div"><ul class="detail-bullet-list">
    ${item('Page numbers source ISBN', '2222222222')}
    ${item('Print length', '42 pages')}
    ${item('Publication date', 'January 1, 2020')}
    ${item('Publisher', 'A &amp; B')}
    </ul></div>
    <a class="a-size-base a-link-normal a-text-normal" href="author">Author</a>
    ${product('{"inlineContent":"ISBN 3333333333"}')}`);
  expect(parseBookMetadata(doc)).toEqual({
    isbn: '2222222222',
    pages: '42 pages',
    publicationDate: 'January 1, 2020',
    publisher: 'A & B',
    authorUrl: 'https://amazon.com/author',
  });
});

it.each([
  ['{"inlineContent":"ISBN 3333333333"}', '3333333333'],
  ['{"inlineContent":42}', '1111111111'],
  ['malformed', '1111111111'],
])('reads the product popover or falls back to the print ISBN for %s', (data, isbn) => {
  expect(parseBookMetadata(parseHtml(product(data))).isbn).toBe(isbn);
});

it('keeps the relative sign-out link and rejects a missing link', () => {
  const doc = parseHtml('<a id="settings-link-logout" href="/logout?a=1&amp;b=2">Exit</a>');
  expect(parseSignoutLink(doc)).toBe('/logout?a=1&b=2');
  expect(() => parseSignoutLink(parseHtml(''))).toThrow('Could not parse logout link');
});
