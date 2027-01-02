import { get } from 'svelte/store';

import { store } from '~/components/syncModal/store';
import { ee } from '~/eventEmitter';
import type { KindleFile } from '~/models';
import { BookExportLimitError, NotebookError } from '~/scraper/notebook';
import { settingsStore } from '~/store';
import type SyncManager from '~/sync/syncManager';

import { syncCancellation } from '../syncCancellation';

import SyncAmazon from './index';

const mockLogin = jest.fn();
const mockBooks = jest.fn();
const mockLibrary = jest.fn();
const mockRows = jest.fn();
jest.mock('electron', () => ({ remote: {} }));
jest.mock('~/components/amazonLoginModal', () => jest.fn(() => ({ doLogin: mockLogin })));
jest.mock('~/scraper', () => ({
  kindleLibrary: (...args: unknown[]) => mockLibrary(...args) as Promise<unknown>,
  scrapeBooks: async (discover: (entry: typeof book, page: number) => void) => {
    const books = (await mockBooks()) as (typeof book)[];
    books.forEach((b, i) => discover(b, i + 1));
    return books;
  },
  scrapeHighlightsForBook: (...args: unknown[]) => mockRows(...args) as Promise<unknown>,
}));

const book = { title: 'Example', author: 'Example', id: '1', asin: 'TEST' };
const manager = {
  planAmazonSync: jest.fn(),
  syncBook: jest.fn(),
  resyncBook: jest.fn(),
};
const amazon = new SyncAmazon(manager as unknown as SyncManager);

beforeEach(() => {
  jest.clearAllMocks();
  settingsStore.actions.logout();
  settingsStore.actions.setAmazonBooks('highlights');
  manager.syncBook.mockResolvedValue(0);
  manager.planAmazonSync.mockResolvedValue({ books: [book], files: {} });
  mockLogin.mockResolvedValue(true);
  mockBooks.mockResolvedValue([book]);
  mockRows.mockResolvedValue([]);
});

it('releases the lock on a thrown or abandoned login', async () => {
  mockLogin.mockRejectedValueOnce(new Error('closed')).mockResolvedValueOnce(false);
  await amazon.startSync();
  expect(syncCancellation.isActive).toBe(false);
  await amazon.startSync();
  expect(mockLogin).toHaveBeenCalledTimes(2);
  expect(get(store).status).toBe('idle');
  expect(syncCancellation.isActive).toBe(false);
});

it('does not save a book when cancelled during retrieval', async () => {
  mockRows.mockImplementationOnce(() => {
    syncCancellation.cancel();
    return [];
  });
  await amazon.startSync();
  expect(manager.syncBook).not.toHaveBeenCalled();
  expect(get(store).status).toBe('sync:cancelled');
  expect(get(store).run.cancelled).toBe(true);
  expect(get(store).run.results.get(book).status).toBe('incomplete');
});

it('keeps vault failures in the completion summary without advancing the last success', async () => {
  const onSuccess = jest.fn();
  ee.on('syncSessionSuccess', onSuccess);
  manager.syncBook.mockRejectedValueOnce(new Error('vault unavailable'));
  await amazon.startSync();
  ee.off('syncSessionSuccess', onSuccess);
  expect(onSuccess).not.toHaveBeenCalled();
  expect(get(store).erroredJobs).toHaveLength(1);
  expect(get(store).status).toBe('sync:complete');
});

it('stops on an unexpected notebook page without saving a book', async () => {
  const books = [book, { ...book, asin: 'NEXT' }];
  mockBooks.mockResolvedValueOnce(books);
  manager.planAmazonSync.mockResolvedValueOnce({ books, files: {} });
  mockRows.mockRejectedValueOnce(new NotebookError('unexpected page'));
  await amazon.startSync();
  expect(mockRows).toHaveBeenCalledTimes(1);
  expect(get(store).syncError).toContain('unexpected page');
  expect(manager.syncBook).not.toHaveBeenCalled();
});

it('names the book and place where a sync or resync stops', async () => {
  const onFailure = jest.fn();
  ee.on('resyncFailure', onFailure);
  const titled = { ...book, title: 'Example (2)' };
  manager.planAmazonSync.mockResolvedValueOnce({ books: [titled], files: {} });
  mockRows
    .mockRejectedValueOnce(new NotebookError('Sign in again.'))
    .mockRejectedValueOnce(new BookExportLimitError('12'));
  await amazon.startSync();
  expect(get(store).syncError).toBe('Error: Sync stopped at "Example (2)": Sign in again.');
  await amazon.resync({ book } as KindleFile);
  ee.off('resyncFailure', onFailure);
  expect(manager.resyncBook).not.toHaveBeenCalled();
  expect(onFailure).toHaveBeenCalledWith(
    { book },
    `Error: Sync stopped at "Example" (Location 12): a highlight exceeds Amazon's export limit.`
  );
});

it('names no book when the library cannot be read', async () => {
  mockBooks.mockRejectedValueOnce(new NotebookError('Sign in again.'));
  await amazon.startSync();
  expect(get(store).syncError).toBe('Error: Sign in again.');
});

it('resyncs one note without enumerating the library', async () => {
  manager.resyncBook.mockResolvedValueOnce([]);
  await amazon.resync({ book } as KindleFile);
  expect(mockBooks).not.toHaveBeenCalled();
  expect(mockRows).toHaveBeenCalledTimes(1);
  expect(manager.resyncBook).toHaveBeenCalledTimes(1);
});

it('stops before any book is fetched when cancelled during the vault scan', async () => {
  manager.planAmazonSync.mockImplementationOnce(() => {
    syncCancellation.cancel();
    return { books: [book], files: {} };
  });
  await amazon.startSync();
  expect(mockRows).not.toHaveBeenCalled();
  expect(manager.syncBook).not.toHaveBeenCalled();
  expect(get(store).status).toBe('sync:cancelled');
  expect(syncCancellation.isActive).toBe(false);
});

it('allows a clean retry when the vault index cannot be read', async () => {
  manager.planAmazonSync.mockRejectedValueOnce(new Error('Vault not ready'));
  await amazon.startSync();
  expect(get(store).syncError).toContain('Vault not ready');
  expect(mockRows).not.toHaveBeenCalled();
  await amazon.startSync();
  expect(manager.syncBook).toHaveBeenCalledTimes(1);
  expect(get(store).status).toBe('sync:complete');
});

describe('Amazon check history', () => {
  const dated = { ...book, lastAnnotatedDate: new Date(2021, 10, 16) };
  const older = { ...book, lastAnnotatedDate: new Date(2021, 10, 15) };
  const files = { find: () => ({ book: older }) };
  const readChecks = () => get(settingsStore).amazonChecks;

  beforeEach(() => {
    mockBooks.mockResolvedValue([dated]);
    manager.planAmazonSync.mockResolvedValue({ books: [dated], files });
  });

  it('remembers a date-only change while leaving the old property intact', async () => {
    mockRows.mockResolvedValueOnce([{ text: 'Already saved' }]);
    await amazon.startSync();
    expect(readChecks().TEST).toMatchObject({
      annotated: '2021-11-16',
      noteDate: '2021-11-15',
      empty: false,
    });
    expect(get(store).highlightsAdded).toBe(0);
    expect(get(store).highlightsSynced).toBe(1);
  });

  it('reports newly written highlights separately from those checked', async () => {
    mockRows.mockResolvedValueOnce([{ text: 'Old' }, { text: 'New' }]);
    manager.syncBook.mockResolvedValueOnce(1);
    await amazon.startSync();
    expect(get(store).highlightsAdded).toBe(1);
    expect(get(store).highlightsSynced).toBe(2);
    expect(readChecks().TEST.noteDate).toBeUndefined();
  });

  it('retains completed empty checks across an interruption and retries the failed book', async () => {
    const next = { ...dated, asin: 'TWO' };
    mockBooks.mockResolvedValueOnce([dated, next]);
    manager.planAmazonSync.mockResolvedValueOnce({ books: [dated, next], files });
    mockRows.mockResolvedValueOnce([]).mockRejectedValueOnce(new NotebookError('Expired'));
    await amazon.startSync();
    expect(readChecks().TEST.empty).toBe(true);
    expect(readChecks().TWO).toBeNull();
    expect(get(store).syncError).toContain('Expired');
    expect([...get(store).run.results.values()]).toMatchObject([
      { status: 'unchanged', found: 0, added: 0, notebookPage: 1 },
      { status: 'failed', reason: 'Expired', notebookPage: 2 },
    ]);
  });

  it('continues past an export limit and retries only that book without recording a full success', async () => {
    const limited = { ...dated, asin: 'LIMITED' };
    const later = { ...dated, asin: 'LAST' };
    const books = [dated, limited, later];
    mockBooks.mockResolvedValue(books);
    manager.planAmazonSync.mockResolvedValue({ books, files });
    const lastSuccess = get(settingsStore).lastSyncDate;
    mockRows.mockResolvedValueOnce([]).mockRejectedValueOnce(new BookExportLimitError('456'));
    await amazon.startSync();

    expect(manager.syncBook).toHaveBeenCalledTimes(2);
    expect(manager.syncBook).toHaveBeenNthCalledWith(
      1,
      dated,
      [],
      files,
      expect.objectContaining({ book: dated }),
      expect.objectContaining({ highlightsFolder: '/' })
    );
    expect(manager.syncBook).toHaveBeenNthCalledWith(
      2,
      later,
      [],
      files,
      expect.objectContaining({ book: later }),
      expect.objectContaining({ highlightsFolder: '/' })
    );
    expect(get(store).status).toBe('sync:complete');
    expect(get(store).erroredJobs).toEqual([
      {
        book: limited,
        reason:
          "Amazon's export limit affected a highlight (Location 456). This book was left unchanged.",
      },
    ]);
    expect(get(settingsStore).lastSyncDate).toBe(lastSuccess);
    expect(readChecks().TEST.empty).toBe(true);
    expect(readChecks().LIMITED).toBeNull();
    expect(readChecks().LAST.empty).toBe(true);

    mockRows.mockClear();
    await amazon.startSync([limited.asin]);
    expect(mockRows).toHaveBeenCalledTimes(1);
    expect(mockRows).toHaveBeenCalledWith(
      limited,
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ hostname: 'amazon.com' })
    );
    expect(readChecks().LIMITED.empty).toBe(true);
    expect(get(store).erroredJobs).toEqual([]);
  });

  it('does not reuse old results after failed or cancelled writes', async () => {
    await amazon.startSync();
    expect(readChecks().TEST.empty).toBe(true);
    manager.syncBook.mockRejectedValueOnce(new Error('Could not save'));
    await amazon.startSync();
    expect(readChecks().TEST).toBeNull();
    manager.syncBook.mockImplementationOnce(() => syncCancellation.cancel());
    await amazon.startSync();
    expect(readChecks().TEST).toBeNull();
  });

  it('does not mistake inaccessible highlights for an empty notebook', async () => {
    mockRows.mockImplementationOnce(
      (_book: unknown, _cancel: unknown, skipped: (count: number) => void) => {
        skipped(1);
        return [];
      }
    );
    await amazon.startSync();
    expect(readChecks().TEST).toBeNull();
  });

  it('retries missing content even when its attached note was imported', async () => {
    mockRows.mockImplementationOnce(
      (_book: unknown, _cancel: unknown, skipped: (count: number) => void) => {
        skipped(1);
        return [{ text: '', note: 'Memo' }];
      }
    );
    manager.syncBook.mockResolvedValueOnce(1);
    await amazon.startSync();
    expect(readChecks().TEST).toBeNull();
    expect(get(store).run.results.get(dated)).toMatchObject({ found: 1, unavailable: 1 });
  });

  it('invalidates old and in-flight checks on folder, region or account changes', async () => {
    await amazon.startSync();
    const stale = readChecks();
    settingsStore.actions.setHighlightsFolder('Other');
    expect(readChecks()).toEqual({});
    settingsStore.actions.saveAmazonChecks(stale, stale);
    expect(readChecks()).toEqual({});
    await amazon.startSync();
    expect(readChecks().TEST).toBeDefined();
    settingsStore.actions.setAmazonRegion('japan');
    expect(readChecks()).toEqual({});
    await amazon.startSync();
    settingsStore.actions.logout();
    expect(readChecks()).toEqual({});
    settingsStore.actions.setAmazonRegion('global');
    settingsStore.actions.setHighlightsFolder('/');
  });
});

it('matches the whole library but fetches only the books requested for retry', async () => {
  const other = { ...book, asin: 'OTHER' };
  mockBooks.mockResolvedValueOnce([other, book]);
  manager.planAmazonSync.mockResolvedValueOnce({ books: [other, book], files: {} });
  const lastFullSync = get(settingsStore).lastSyncDate;
  await amazon.startSync([book.asin]);
  expect(get(settingsStore).lastSyncDate).toBe(lastFullSync);
  expect(get(store).run.retry).toBe(true);
  expect([...get(store).run.results.values()]).toMatchObject([
    { book, notebookPage: 2, status: 'unchanged' },
  ]);
  expect(manager.planAmazonSync).toHaveBeenCalledWith(
    [other, book],
    expect.objectContaining({ retry: true }),
    expect.objectContaining({ highlightsFolder: '/' })
  );
  expect(mockRows).toHaveBeenCalledTimes(1);
  expect(mockRows).toHaveBeenCalledWith(
    book,
    expect.any(Function),
    expect.any(Function),
    expect.objectContaining({ hostname: 'amazon.com' })
  );
  expect(get(store).status).toBe('sync:complete');
});

it('does not claim a successful retry when a book is missing', async () => {
  await amazon.startSync(['MISSING']);
  expect(mockRows).not.toHaveBeenCalled();
  expect(get(store).syncError).toContain('full sync');
});

it('advances the Amazon date only after a full successful run', async () => {
  const history = () => get(settingsStore).lastSyncBySource;
  await amazon.startSync();
  const completed = history();
  expect(completed.amazon).toBe(get(settingsStore).lastSyncDate.toISOString());

  manager.resyncBook.mockResolvedValueOnce([]);
  await amazon.resync({ book } as KindleFile);
  expect(history()).toBe(completed);
  await amazon.startSync([book.asin]);
  expect(history()).toBe(completed);
  manager.syncBook.mockRejectedValueOnce(new Error('unavailable'));
  await amazon.startSync();
  expect(history()).toBe(completed);
  mockRows.mockImplementationOnce(() => {
    syncCancellation.cancel();
    return [];
  });
  await amazon.startSync();
  expect(history()).toBe(completed);
});

it('cannot restore an invalidated Amazon date after the account changes mid-run', async () => {
  manager.syncBook.mockImplementationOnce(() => {
    settingsStore.actions.logout();
    return Promise.resolve(0);
  });
  await amazon.startSync();
  expect(get(settingsStore).lastSyncBySource.amazon).toBeUndefined();
  expect(get(store).syncError).toContain('settings changed');
});

it('stops after a delayed login when cancelled', async () => {
  const sync = amazon.startSync();
  syncCancellation.cancel();
  await sync;
  expect(mockBooks).not.toHaveBeenCalled();
  expect(syncCancellation.isActive).toBe(false);
});

describe('optional Kindle library', () => {
  const extra = { ...book, asin: 'NEW', amazonSource: 'library' as const };
  it('does not contact the library by default', async () => {
    await amazon.startSync();
    expect(mockLibrary).not.toHaveBeenCalled();
  });

  it('keeps the notebook edition on overlap, retains returned books and skips annotation requests for library additions', async () => {
    settingsStore.actions.setAmazonBooks('all');
    const notebook = { ...book };
    const returned = { ...book, asin: 'RETURNED' };
    mockBooks.mockResolvedValueOnce([notebook, returned]);
    mockLibrary.mockResolvedValueOnce(
      new Map([
        [book.asin, { ...extra, asin: book.asin, title: 'Other' }],
        [extra.asin, extra],
      ])
    );
    manager.planAmazonSync.mockImplementationOnce((books: unknown[]) => ({
      books,
      files: {},
    }));
    await amazon.startSync();
    expect(mockRows.mock.calls.map(([item]): unknown => item)).toEqual([notebook, returned]);
    expect(manager.syncBook).toHaveBeenCalledTimes(3);
    expect(get(settingsStore).amazonChecks).not.toHaveProperty('NEW');
    const results = get(store).run.results;
    expect([...results.keys()]).toEqual([notebook, returned, extra]);
    expect(results.get(extra).notebookPage).toBeUndefined();
    expect(results.get(notebook).notebookPage).toBe(1);
  });

  it('continues notebook imports and reports an incomplete run on a library failure', async () => {
    settingsStore.actions.setAmazonBooks('all');
    mockLibrary.mockRejectedValueOnce(new Error('private response'));
    const previous = get(settingsStore).lastSyncBySource.amazon;
    await amazon.startSync();
    expect(mockRows).toHaveBeenCalledTimes(1);
    expect(manager.syncBook).toHaveBeenCalledTimes(1);
    expect(get(store).run.warning).toContain('Retry sync');
    expect(get(store).run.warning).not.toContain('private');
    expect(get(settingsStore).lastSyncBySource.amazon).toBe(previous);
  });

  it('stops before planning on cancellation during library discovery', async () => {
    settingsStore.actions.setAmazonBooks('all');
    mockLibrary.mockImplementationOnce(() => {
      syncCancellation.cancel();
      return new Map();
    });
    await amazon.startSync();
    expect(manager.planAmazonSync).not.toHaveBeenCalled();
    expect(get(store).run.cancelled).toBe(true);
  });
});

it('discards late notebook results and checks on plugin unload', async () => {
  const checks = get(settingsStore).amazonChecks;
  mockRows.mockImplementationOnce(() => {
    syncCancellation.shutdown();
    return [];
  });
  await amazon.startSync();
  expect(manager.syncBook).not.toHaveBeenCalled();
  expect(get(settingsStore).amazonChecks).toBe(checks);
  expect(syncCancellation.isActive).toBe(false);
});
