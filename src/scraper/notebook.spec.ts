/** @jest-environment jsdom */
import { AmazonRegions } from '~/amazonRegion';
import { ee } from '~/eventEmitter';
import HighlightRenderer from '~/rendering/renderer/highlightRenderer';

import { BookExportLimitError, checkNextPage } from './notebook';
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
  mockFetch.mockResolvedValueOnce({
    status,
    ok: status >= 200 && status < 300,
    text: () => html,
  });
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
  const discovery = jest.fn();
  const books = await scrapeBooks(discovery);
  expect(discovery).toHaveBeenCalledTimes(980);
  expect(discovery).toHaveBeenNthCalledWith(80, books[79], 1);
  expect(discovery).toHaveBeenNthCalledWith(81, books[80], 2);
  expect(discovery).toHaveBeenLastCalledWith(books[979], 13);
  expect(books.map((entry) => entry.asin)).toEqual(ids);
  expect(mockFetch).toHaveBeenCalledTimes(13);
  expect(mockFetch).toHaveBeenNthCalledWith(
    2,
    'https://read.amazon.com/notebook?library=list&token=page%2B0%3D',
    expect.anything()
  );
});

it('scopes book details to each library row and keeps the cover source', async () => {
  respond(
    marker +
      list(['A', 'B']).replace(
        'Example</h2>',
        `A &amp; B</h2>
    <p class="kp-notebook-searchable">By: Example Writer</p>
    <img class="kp-notebook-cover-image" src="/cover._SY80.jpg">
    <input id="kp-notebook-annotated-date" value="November 15, 2021">`
      )
  );
  const [first, second] = await scrapeBooks();
  expect(first).toMatchObject({
    title: 'A & B',
    author: 'Example Writer',
    imageUrl: '/cover._SX1024.jpg',
    lastAnnotatedDate: new Date(2021, 10, 15),
  });
  expect(second).toMatchObject({ title: 'Example', author: '', imageUrl: undefined });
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

it('keeps the page and location of each annotation distinct in templates and links (#213)', async () => {
  respond(
    page('Highlight (yellow) - Chapter 1 &gt; Page 14 · Location 133', 'next').replace(
      'value="1234"',
      'value="133"'
    )
  );
  respond(
    page('Note - Chapter 1 &gt; Page 14 · Location 134')
      .replace('value="1234"', 'value="134"')
      .replace('<span id="highlight">Sample</span>', '<span id="note">Memo</span>')
  );
  const rows = await scrapeHighlights(book);
  const renderer = new HighlightRenderer(
    '{{page}} {{location}} {{appLink}}',
    undefined,
    false
  );
  expect(rows.map((row) => renderer.render(row, book))).toEqual([
    '14 133 kindle://book?action=open&asin=EXAMPLE&location=133',
    '14 134 kindle://book?action=open&asin=EXAMPLE&location=134',
  ]);
  expect(rows[1].note).toBe('Memo');
});

it.each([
  ['Highlight | Page: 14 · Location: 1,234', '14'],
  ['Page: 1,234', '1,234'],
  ['Note | Location: 1,235', null],
  ['Page 14', '14'],
  ['Location 1234', null],
  ['Note | Seite: 14 · Position: 1.234', '14'],
  ['Chapter 3: Title | Location: 1,234', null],
  ['Highlight &gt; Page Turner &gt; Location: 1,234', null],
  ['Highlight | Page: xiv', 'xiv'],
])(
  'reads the page field in %s independently from the hidden Kindle location',
  async (header, expected) => {
    respond(page(header));
    const [row] = await scrapeHighlights(book);
    expect(row).toMatchObject({ page: expected, location: '1234' });
  }
);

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

const annotationFields = (token = '', state = '') =>
  `<input class="kp-notebook-annotations-next-page-start" value="${token}">
   <input class="kp-notebook-content-limit-state" value="${state}">`;

it('keeps notes and adjacent highlights when Amazon omits the highlighted content', async () => {
  const row = (location: number, content: string) =>
    `<div class="a-row a-spacing-base"><input id="kp-annotation-location" value="${location}">${content}</div>`;
  const missing = '<span class="kp-notebook-highlight-empty-text"></span>';
  const unavailable = jest.fn();
  respond(
    row(1, missing + '<span id="note">A &amp; B<br>Second line</span>') +
      row(2, '<span id="highlight"><img src="/image"></span><span id="note"><br></span>') +
      annotationFields('next')
  );
  respond(
    row(3, '<span id="note">Standalone</span>') +
      row(
        4,
        '<span id="highlight" class="kp-notebook-highlight kp-notebook-highlight-blue">A &amp; B</span>'
      ) +
      annotationFields()
  );
  const results = await scrapeHighlights(book, undefined, unavailable);
  expect(unavailable).toHaveBeenCalledTimes(1);
  expect(unavailable).toHaveBeenCalledWith(2);
  expect(results).toMatchObject([
    { location: '1', text: '', note: 'A &amp; B\nSecond line' },
    { location: '3', text: '', note: 'Standalone' },
    { location: '4', text: 'A & B', color: 'blue' },
  ]);
});

it('does not mistake a malformed annotation for an image', async () => {
  respond(page('Page 1').replace('>Sample<', '><'));
  await expect(scrapeHighlights(book)).rejects.toThrow('unexpected');
});

it('accepts an explicitly empty book', async () => {
  respond(annotationFields());
  await expect(scrapeHighlights(book)).resolves.toEqual([]);
});

it('follows empty library fragments through to the last page on Amazon Japan (#406)', async () => {
  respond(marker + list(['A', 'A'], '2'));
  for (const next of ['3', '4', '5']) respond(list([], next));
  respond(list(['B'], '6'));
  respond(list([], '7'));
  respond(list([]));
  const discovery = jest.fn();
  const books = await scrapeBooks(discovery, AmazonRegions.japan);
  expect(books.map((b) => b.asin)).toEqual(['A', 'B']);
  expect(discovery).toHaveBeenCalledTimes(2);
  expect(discovery).toHaveBeenLastCalledWith(books[1], 5);
  expect(mockFetch).toHaveBeenCalledTimes(7);
  expect(mockFetch).toHaveBeenLastCalledWith(
    'https://read.amazon.co.jp/notebook?library=list&token=7',
    expect.anything()
  );
});

it.each(['', list([], 'more'), list([], 'bad%'), list([]) + list([]), marker + list([])])(
  'rejects invalid empty library fragments (%#)',
  async (fragment) => {
    respond(marker + list(['A'], 'more'));
    respond(fragment);
    await expect(scrapeBooks()).rejects.toThrow('unexpected');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  }
);

it('follows the token on an empty first library page', async () => {
  respond(marker + list([], 'more'));
  respond(list(['A']));
  const discovery = jest.fn();
  const books = await scrapeBooks(discovery);
  expect(books.map((b) => b.asin)).toEqual(['A']);
  expect(discovery).toHaveBeenCalledWith(books[0], 2);
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

it('follows highlight tokens through empty pages and forwards the latest content limit state', async () => {
  respond(annotationFields('second'));
  respond(page('Page: 1', 'third'));
  respond(annotationFields('fourth', 'old'));
  respond(annotationFields('next%2B5', 'new%3D'));
  respond(page('Page: 2', 'last'));
  respond(annotationFields('', 'end'));

  const highlights = await scrapeHighlights(book);
  expect(highlights.map((h) => h.page)).toEqual(['1', '2']);
  expect(mockFetch).toHaveBeenCalledTimes(6);
  expect(mockFetch).toHaveBeenNthCalledWith(
    5,
    'https://read.amazon.com/notebook?asin=EXAMPLE&contentLimitState=new%3D&token=next%2B5',
    expect.anything()
  );
});

it('returns no highlights when all pages are empty and the final token is empty', async () => {
  respond(annotationFields('more'));
  respond(annotationFields());
  await expect(scrapeHighlights(book)).resolves.toEqual([]);
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

it.each([
  annotationFields('repeat'),
  annotationFields('bad%'),
  annotationFields() + annotationFields(),
  '<input class="kp-notebook-annotations-next-page-start">',
  '<input class="kp-notebook-content-limit-state">',
])('rejects invalid empty highlight fragments (%#)', async (fragment) => {
  respond(page('Page: 1', 'repeat'));
  respond(fragment);
  await expect(scrapeHighlights(book)).rejects.toThrow('unexpected');
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

it.each([
  ['<div><span id="highlight">Orphaned</span></div>', 'unexpected'],
  ['<div class="kp-notebook-highlight-truncated"></div>', 'export limit'],
  ['<div class="kp-notebook-highlight-hidden"></div>', 'export limit'],
])(
  'rejects a fragment with a valid annotation and another unread annotation',
  async (extra, message) => {
    respond(page('Page: 1') + extra);
    await expect(scrapeHighlights(book)).rejects.toThrow(message);
  }
);

it.each(['hidden', 'truncated'])(
  'rejects the whole book for a %s highlight on a later page',
  async (kind) => {
    respond(page('Page: 1', 'more'));
    respond(
      page('Page: 2').replace(
        'id="highlight"',
        `id="highlight" class="kp-notebook-highlight-${kind}"`
      )
    );
    await expect(scrapeHighlights(book)).rejects.toBeInstanceOf(BookExportLimitError);
  }
);

it('keeps a repeated cursor fatal even if a highlight is restricted', async () => {
  respond(page('Page: 1', 'repeat'));
  respond(page('Page: 2', 'repeat') + '<div class="kp-notebook-highlight-hidden"></div>');
  await expect(scrapeHighlights(book)).rejects.toThrow('unexpected');
});

it('locates a highlight past the export limit only when the marker is in its row', async () => {
  const marker = '<div class="kp-notebook-highlight-truncated"></div>';
  const message = "a highlight exceeds Amazon's export limit.";
  respond(page('Page: 1').replace('<span id="highlight">', marker + '$&'));
  await expect(scrapeHighlights(book)).rejects.toMatchObject({
    message,
    place: ' (Location 1234)',
  });
  respond(page('Page: 1') + marker);
  await expect(scrapeHighlights(book)).rejects.toMatchObject({ message, place: '' });
});

it.each([
  ['<form name="signIn"><input id="ap_email"></form>', 'sign-in'],
  ['<form action="/errors/validateCaptcha"></form>', 'CAPTCHA'],
])(
  'recognizes an interrupted session even when notebook fields remain',
  async (form, message) => {
    respond(page('Page: 1', 'more'));
    respond(annotationFields() + form);
    await expect(scrapeHighlights(book)).rejects.toThrow(message);
  }
);

it('rejects an HTTP partial response even if it contains parsable notebook fields', async () => {
  respond(marker + list(['A']), 206);
  await expect(scrapeBooks()).rejects.toThrow('HTTP 206');
});

it('allows a complete thousand-page notebook and stops before another continuation', () => {
  const seen = new Set<string>();
  for (let i = 1; i < 1000; i++) checkNextPage(String(i), seen);
  expect(() => checkNextPage('', seen)).not.toThrow();
  expect(() => checkNextPage('1000', seen)).toThrow('1,000 notebook pages');
});

it('uses one explicit marketplace for pagination and links', async () => {
  respond(marker + list(['A'], 'abc'));
  respond(list(['B']));
  const books = await scrapeBooks(undefined, AmazonRegions.germany);
  expect(books.map((book) => book.url)).toEqual([
    'https://amazon.de/dp/A',
    'https://amazon.de/dp/B',
  ]);
  expect(mockFetch.mock.calls.map(([url]: [string]) => url)).toEqual([
    'https://lesen.amazon.de/notebook',
    'https://lesen.amazon.de/notebook?library=list&token=abc',
  ]);
});

it('syncs Polish books and highlights through the global Kindle notebook', async () => {
  const region = AmazonRegions.poland;
  respond(
    marker +
      list(['PL1']).replace(
        'Example</h2>',
        'Żółty dom</h2><p class="kp-notebook-searchable">Autor: Jan Łukasz</p>' +
          '<input id="kp-notebook-annotated-date" value="12 sierpnia 2025">'
      )
  );
  respond(page('Strona 42 | Lokalizacja 1234', 'next').replace('Sample', 'Światło'));
  respond(page('Lokalizacja: 1234–1235'));
  const [entry] = await scrapeBooks(undefined, region);
  expect(entry).toMatchObject({
    title: 'Żółty dom',
    author: 'Jan Łukasz',
    lastAnnotatedDate: new Date(2025, 7, 12),
    url: 'https://amazon.com/dp/PL1',
  });
  const passages = await scrapeHighlights(entry, undefined, undefined, region);
  expect(passages).toMatchObject([
    { page: '42', location: '1234', text: 'Światło' },
    { page: null, location: '1234' },
  ]);
  expect(mockFetch.mock.calls.map(([url]: [string]) => url)).toEqual([
    'https://read.amazon.com/notebook',
    'https://read.amazon.com/notebook?asin=PL1&contentLimitState=&token=',
    'https://read.amazon.com/notebook?asin=PL1&contentLimitState=a%2Bb&token=next',
  ]);
});

it('never opens an Amazon highlight URL for a local book without an ASIN', async () => {
  await expect(scrapeHighlights({ ...book, asin: undefined })).rejects.toThrow('identifier');
  expect(mockFetch).not.toHaveBeenCalled();
});
