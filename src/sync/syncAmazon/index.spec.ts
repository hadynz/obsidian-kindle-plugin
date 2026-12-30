import { get } from 'svelte/store';

import { store } from '~/components/syncModal/store';
import { ee } from '~/eventEmitter';
import type { KindleFile } from '~/models';
import { NotebookError } from '~/scraper/notebook';
import type SyncManager from '~/sync/syncManager';

import { syncCancellation } from '../syncCancellation';

import SyncAmazon from './index';

const mockLogin = jest.fn();
const mockBooks = jest.fn();
const mockRows = jest.fn();
jest.mock('electron', () => ({ remote: {} }));
jest.mock('~/components/amazonLoginModal', () => jest.fn(() => ({ doLogin: mockLogin })));
jest.mock('~/scraper', () => ({
  scrapeBooks: () => mockBooks() as Promise<unknown>,
  scrapeHighlightsForBook: () => mockRows() as Promise<unknown>,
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
  mockRows.mockRejectedValueOnce(new NotebookError('unexpected page'));
  await amazon.startSync();
  expect(get(store).syncError).toContain('unexpected page');
  expect(manager.syncBook).not.toHaveBeenCalled();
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
