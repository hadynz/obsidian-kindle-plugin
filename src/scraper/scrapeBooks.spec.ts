import { parseAuthor } from './scrapeBooks';

jest.mock('electron', () => ({
  BrowserWindow: {},
  remote: {},
}));

describe('parseAuthor', () => {
  it('Parses scraped author (English)', () => {
    const scrapedAuthor = parseAuthor('By: John Doe');
    expect(scrapedAuthor).toEqual('John Doe');
  });

  it('Parses scraped author (French)', () => {
    const scrapedAuthor = parseAuthor('Par: John Doe');
    expect(scrapedAuthor).toEqual('John Doe');
  });

  it('Parses scraped author without a prefix (theoretical only)', () => {
    const scrapedAuthor = parseAuthor('John Doe');
    expect(scrapedAuthor).toEqual('John Doe');
  });
});
