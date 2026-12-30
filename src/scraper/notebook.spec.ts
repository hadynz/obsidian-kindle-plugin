import { ee } from '~/eventEmitter';

import scrapeHighlights from './scrapeBookHighlights';
import scrapeBooks from './scrapeBooks';

const mockFetch = jest.fn();
jest.mock('electron', () => ({
  remote: { session: { fromPartition: () => ({ fetch: mockFetch }) } },
}));

const marker = '<input id="kp-notebook-check-validity">';
const list = (books: string[], token = '') =>
  books
    .map(
      (id) => `<div class="kp-notebook-library-each-book" id="${id}">
  <h2 class="kp-notebook-searchable">Example</h2></div>`
    )
    .join('') + `<input class="kp-notebook-library-next-page-start" value="${token}">`;
const book = { id: '1', asin: 'EXAMPLE', title: 'Example', author: 'Author' };
const page = (header: string, token = '') => `
  <div class="a-row a-spacing-base">
    <span id="annotationNoteHeader">${header}</span>
    <input id="kp-annotation-location" value="1234">
    <span id="highlight">Sample</span>
  </div>
  <input class="kp-notebook-annotations-next-page-start" value="${token}">
  <input class="kp-notebook-content-limit-state" value="a%2Bb">`;

function respond(html: string, status = 200) {
  mockFetch.mockResolvedValueOnce({ status, ok: status === 200, text: () => html });
}

beforeEach(() => {
  mockFetch.mockReset();
});

it('reads a 980-book notebook including overlapping pages without waiting for scrolling', async () => {
  const ids = Array.from({ length: 980 }, (_, i) => 'TEST' + String(i));
  for (let start = 0; start < ids.length; start += 80) {
    respond(
      (start ? '' : marker) +
        list(
          ids.slice(Math.max(0, start - 1), start + 80),
          start + 80 < ids.length ? 'page%2B' + String(start) + '%3D' : ''
        )
    );
  }
  const books = await scrapeBooks();
  expect(books.map((entry) => entry.asin)).toEqual(ids);
  expect(mockFetch).toHaveBeenCalledTimes(13);
  expect(mockFetch).toHaveBeenNthCalledWith(
    2,
    'https://read.amazon.com/notebook?library=list&token=page%2B0%3D',
    expect.anything()
  );
});

it('accepts an explicitly empty library', async () => {
  respond(marker + '<input class="kp-notebook-library-next-page-start">');
  expect(await scrapeBooks()).toEqual([]);
});

it.each(['x&bad=1', 'bad%', 'a#b', 'a+b', 'a'.repeat(4097)])(
  'rejects malformed cursors',
  async (token) => {
    respond(marker + list(['A'], token));
    await expect(scrapeBooks()).rejects.toThrow('unexpected');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  }
);

it('stops instead of returning a partial library when a cursor repeats', async () => {
  respond(marker + list(['A'], 'next'));
  respond(list(['B'], 'next'));
  await expect(scrapeBooks()).rejects.toThrow('unexpected');
});

it('preserves both encoded values and distinguishes pages from grouped locations', async () => {
  respond(page('Note | Location: 1,234', 'more%3D'));
  respond(page('Note | Seite:&nbsp;2.345'));
  const rows = await scrapeHighlights(book);
  expect(rows.map((row) => row.page)).toEqual([null, '2.345']);
  expect(mockFetch).toHaveBeenCalledTimes(2);
  expect(mockFetch).toHaveBeenNthCalledWith(
    2,
    'https://read.amazon.com/notebook?asin=EXAMPLE&contentLimitState=a%2Bb&token=more%3D',
    expect.anything()
  );
});

it('rejects a repeated highlight cursor', async () => {
  respond(page('Page: 1', 'repeat'));
  respond(page('Page: 2', 'repeat'));
  await expect(scrapeHighlights(book)).rejects.toThrow('unexpected');
});

it.each(['', '<h1>Error</h1>', marker + page('Page: 1'), '<input type="password">'])(
  'rejects an invalid fragment instead of saving a partial book',
  async (html) => {
    respond(page('Page: 1', 'next'));
    respond(html);
    await expect(scrapeHighlights(book)).rejects.toThrow();
  }
);

it('reports a sign-in redirect without logging its target', async () => {
  respond('', 302);
  await expect(scrapeBooks()).rejects.toThrow('sign-in');
});

it('can cancel a stalled request', async () => {
  mockFetch.mockReturnValueOnce(new Promise(() => undefined));
  const result = scrapeBooks();
  ee.emit('syncCancelRequested');
  await expect(result).rejects.toThrow('cancelled');
});

it('bounds the wait for an unresponsive notebook', async () => {
  jest.useFakeTimers();
  try {
    mockFetch.mockReturnValueOnce(new Promise(() => undefined));
    const result = scrapeBooks();
    jest.advanceTimersByTime(30000);
    await expect(result).rejects.toThrow('too long');
  } finally {
    jest.useRealTimers();
  }
});

it('rejects missing library fields even if the page looks empty', async () => {
  respond(marker);
  await expect(scrapeBooks()).rejects.toThrow('unexpected');
  respond(list([]));
  await expect(scrapeBooks()).rejects.toThrow('unexpected');
});

it('reports skipped image-only highlights and keeps their notes', async () => {
  const log = jest.fn();
  ee.on('syncLog', log);
  const image = '<span class="kp-notebook-highlight-empty-text"></span>';
  respond(page('Page: 1').replace('<span id="highlight">Sample</span>', image));
  expect(await scrapeHighlights(book)).toEqual([]);
  ee.off('syncLog', log);
  expect(log).toHaveBeenCalledWith(expect.stringContaining('Skipped 1'));
  respond(
    page('Page: 1').replace(
      '<span id="highlight">Sample</span>',
      image + '<span id="note">Memo</span>'
    )
  );
  expect(await scrapeHighlights(book)).toMatchObject([{ note: 'Memo' }]);
});
