/** @jest-environment jsdom */
import { AmazonRegions } from '~/amazonRegion';

import { kindleLibrary } from './kindleLibrary';

const mockFetch = jest.fn();
jest.mock('electron', () => ({
  remote: { session: { fromPartition: () => ({ fetch: mockFetch }) } },
}));

const ebook = {
  asin: 'BOOK',
  resourceType: 'EBOOK',
  title: 'A book',
  authors: ['First', 'Second'],
};
function page(itemsList: unknown[], paginationToken?: unknown) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    status: 200,
    text: () => JSON.stringify({ itemsList, paginationToken }),
  });
}
beforeEach(() => {
  mockFetch.mockReset();
});

it('uses the regional reader, follows raw cursors across empty pages and deduplicates ebooks', async () => {
  page([ebook, { ...ebook, asin: 'SAMPLE', resourceType: 'EBOOK_SAMPLE' }], 'a+/=');
  page([], 'again');
  page([ebook, { ...ebook, asin: 'LAST', authors: undefined }]);
  const books = await kindleLibrary(AmazonRegions.france, () => false);
  expect([...books.keys()]).toEqual(['BOOK', 'LAST']);
  expect(books.get('BOOK')).toMatchObject({
    author: 'First, Second',
    url: 'https://amazon.fr/dp/BOOK',
    amazonSource: 'library',
  });
  expect(books.get('LAST').author).toBe('');
  expect(mockFetch).toHaveBeenNthCalledWith(
    2,
    'https://lire.amazon.fr/kindle-library/search?libraryType=BOOKS&sortType=acquisition_desc&querySize=50&query=&paginationToken=a%2B%2F%3D',
    expect.objectContaining({ credentials: 'include', redirect: 'manual' })
  );
});

it('rejects a repeated cursor instead of returning a partial library', async () => {
  page([ebook], 'one');
  page([], 'one');
  await expect(kindleLibrary(AmazonRegions.global, () => false)).rejects.toThrow();
});

it.each([
  null,
  { ...ebook, asin: 'bad&id' },
  { ...ebook, title: 2 },
  { ...ebook, authors: [1] },
])('rejects a malformed ebook %#', async (item) => {
  page([ebook], 'two');
  page([item]);
  await expect(kindleLibrary(AmazonRegions.global, () => false)).rejects.toThrow();
});
