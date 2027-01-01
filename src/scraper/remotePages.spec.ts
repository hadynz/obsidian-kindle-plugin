/** @jest-environment jsdom */
import { ee } from '~/eventEmitter';

import { loadRemoteDom } from './loadRemoteDom';
import { parseHtml } from './parseHtml';
import { parseBookMetadata } from './scrapeBookMetadata';

const mockPopup = jest.fn<Record<string, unknown>, [unknown]>();
jest.mock('electron', () => ({
  remote: {
    BrowserWindow: class {
      constructor(options: unknown) {
        return mockPopup(options);
      }
    },
  },
}));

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

it('opens product metadata in the Kindle partition and closes the window even on failure', async () => {
  const popup = {
    loadURL: jest
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Error('offline')),
    webContents: { executeJavaScript: jest.fn().mockResolvedValue('<h1>Example</h1>') },
    isDestroyed: () => false,
    destroy: jest.fn(),
  };
  mockPopup.mockReturnValue(popup);
  const url = 'https://amazon.com/dp/TEST';
  expect((await loadRemoteDom(url)).querySelector('h1').textContent).toBe('Example');
  expect(mockPopup.mock.calls[0][0]).toMatchObject({
    webPreferences: { partition: 'persist:kindle-highlights' },
  });
  await expect(loadRemoteDom(url)).rejects.toThrow('offline');
  expect(popup.destroy).toHaveBeenCalledTimes(2);
});

it('closes a pending metadata window on cancellation', async () => {
  const destroy = jest.fn();
  mockPopup.mockReturnValue({
    loadURL: () => new Promise(() => undefined),
    isDestroyed: () => false,
    destroy,
  });
  const request = loadRemoteDom('https://amazon.com/dp/TEST');
  ee.emit('syncCancelRequested');
  await expect(request).rejects.toThrow('cancelled');
  expect(destroy).toHaveBeenCalledTimes(1);
});
