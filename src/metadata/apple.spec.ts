/** @jest-environment jsdom */
import type { RequestUrlParam } from 'obsidian';

import { appleBooks } from './apple';

const mockRequest = jest.fn<Promise<unknown>, [RequestUrlParam]>();
jest.mock('obsidian', () => ({
  requestUrl: (params: RequestUrlParam) => mockRequest(params),
}));

const book = {
  title: 'Sea & Sky (Kindle Edition): A novel',
  author: 'F. Bell',
  asin: 'PRIVATE123',
};
const item = {
  trackId: 123,
  kind: 'ebook',
  trackName: 'Sea and Sky',
  artistName: 'Fiona Bell',
};
const response = (results: unknown[]) => ({
  status: 200,
  arrayBuffer: new ArrayBuffer(20),
  json: { results },
});

beforeEach(() => {
  mockRequest.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
});

it('sends only the main title and author to the regional Apple storefront and maps the selected ebook', async () => {
  mockRequest.mockResolvedValue(
    response([
      { ...item, trackName: 'Sea and Sky: Study Guide', genres: ['Reference'] },
      { ...item, kind: 'song', genres: ['Music'] },
      {
        ...item,
        genres: ['Books', 'Fantasy', 'Fantasy', ' Science Fiction ', null],
        averageUserRating: 4.5,
        userRatingCount: 101,
        releaseDate: '2024-03-01T00:00:00Z',
        description: '<p>A &amp; B.</p><p>Fiction<br/>only.</p><script>bad()</script>',
        trackViewUrl: 'https://books.apple.com/gb/book/id123',
        artworkUrl100: 'https://example.org/9781111111111.jpg',
      },
    ])
  );
  expect(await appleBooks(book, 'UK')).toEqual({
    genres: ['Fantasy', 'Science Fiction'],
    rating: 4.5,
    ratingCount: 101,
    publicationYear: 2024,
    description: 'A & B.\n\nFiction\nonly.',
    appleBooksUrl: 'https://books.apple.com/gb/book/id123',
  });
  const [params] = mockRequest.mock.calls[0];
  const url = new URL(params.url);
  expect(params).toEqual({ url: params.url, throw: false });
  expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    term: 'Sea & Sky F. Bell',
    media: 'ebook',
    entity: 'ebook',
    limit: '10',
    country: 'gb',
  });
});

it('looks up file imports without an ASIN and ignores bad optional fields', async () => {
  mockRequest.mockResolvedValue(
    response([
      {
        ...item,
        genres: ['Books', 42, 'X\nY', '[[Invalid]]'],
        averageUserRating: 6,
        userRatingCount: -1,
        releaseDate: 'unknown',
        trackViewUrl: 'https://books.apple.com.example.org/jp/',
        description: '[[link]] &lt;b&gt;',
      },
    ])
  );
  expect(await appleBooks({ ...book, asin: undefined }, 'japan')).toEqual({
    description: '\\[\\[link\\]\\] \\<b\\>',
  });
  expect(new URL(mockRequest.mock.calls[0][0].url).searchParams.get('country')).toBe('jp');
});

it('never forwards an ASIN substituted for the title', async () => {
  for (const title of ['', book.asin, ' (Edition) ', 'SEA ' + book.asin.toLowerCase()]) {
    expect(await appleBooks({ ...book, title }, 'global')).toBeUndefined();
  }
  expect(mockRequest).not.toHaveBeenCalled();
});

it('distinguishes a successful search without usable metadata from an error', async () => {
  for (const results of [
    [],
    [item],
    [{ ...item, artistName: 'Another Author', genres: ['Fiction'] }],
  ]) {
    mockRequest.mockResolvedValueOnce(response(results));
    expect(await appleBooks(book, 'global')).toBeUndefined();
  }
});

it('does not reveal queries in network, HTTP, size or payload errors', async () => {
  mockRequest
    .mockRejectedValueOnce(new Error('Private URL: ' + book.title))
    .mockResolvedValueOnce({ ...response([]), status: 429 })
    .mockResolvedValueOnce({ ...response([]), arrayBuffer: new ArrayBuffer(2097153) })
    .mockResolvedValueOnce({ ...response([]), json: { results: 'invalid' } })
    .mockResolvedValueOnce(response([null]));
  for (let i = 0; i < 5; i++)
    await expect(appleBooks(book, 'global')).rejects.toThrow(/^Apple Books lookup failed\.$/);
});

it('times out a stalled request so it cannot block the queue', async () => {
  jest.useFakeTimers();
  mockRequest.mockReturnValue(new Promise(() => undefined));
  const result = appleBooks(book, 'global');
  jest.advanceTimersByTime(20000);
  await expect(result).rejects.toThrow('Apple Books lookup failed.');
});
