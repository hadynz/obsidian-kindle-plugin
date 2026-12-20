import { scrapeBooks } from '~/scraper';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

import SyncAmazon from '.';

const mockDoLogin = jest.fn<Promise<boolean>, []>();

jest.mock('~/components/amazonLoginModal', () =>
  jest.fn().mockImplementation(() => ({ doLogin: mockDoLogin }))
);

jest.mock('~/scraper', () => ({
  scrapeBooks: jest.fn(),
  scrapeHighlightsForBook: jest.fn(),
}));

const mockScrapeBooks = scrapeBooks as jest.MockedFunction<typeof scrapeBooks>;

describe('SyncAmazon.startSync', () => {
  const syncManager = {
    filterBooksToSync: jest.fn().mockReturnValue([]),
  } as unknown as SyncManager;

  beforeEach(() => {
    jest.clearAllMocks();
    syncCancellation.reset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('releases the sync lock when login is abandoned', async () => {
    mockDoLogin.mockResolvedValueOnce(false);

    await new SyncAmazon(syncManager).startSync();

    expect(syncCancellation.isActive).toBe(false);
  });

  it('releases the sync lock when login throws', async () => {
    mockDoLogin.mockRejectedValueOnce(new Error('window failed to open'));

    await new SyncAmazon(syncManager).startSync();

    expect(syncCancellation.isActive).toBe(false);
  });

  it('accepts a new sync after an abandoned login', async () => {
    mockDoLogin.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    mockScrapeBooks.mockResolvedValueOnce([]);

    const syncAmazon = new SyncAmazon(syncManager);
    await syncAmazon.startSync();
    await syncAmazon.startSync();

    expect(mockDoLogin).toHaveBeenCalledTimes(2);
    expect(mockScrapeBooks).toHaveBeenCalledTimes(1);
    expect(syncCancellation.isActive).toBe(false);
  });
});
