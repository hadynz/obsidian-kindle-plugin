import fs from 'fs';
import { get } from 'svelte/store';

import { store } from '~/components/syncModal/store';
import { settingsStore } from '~/store';
import type SyncManager from '~/sync/syncManager';

import { syncCancellation } from '../syncCancellation';

import SyncClippings from './index';

jest.mock('./openDialog', () => ({ openDialog: jest.fn() }));
const entry = (book: string) =>
  [
    book,
    '- Your Highlight on Location 2 | Added on Monday, January 2, 2023 1:00:00 PM',
    '',
    'Excerpt',
    '==========',
    '',
  ].join('\n');

afterEach(() => jest.restoreAllMocks());

it('continues after a broken record and a failed book, leaving last success unchanged', async () => {
  const previous = get(settingsStore).lastSyncDate;
  const file = entry('First') + 'Broken\n==========\n' + entry('Second');
  const read = jest.spyOn(fs, 'readFileSync').mockReturnValueOnce(file);
  const manager = {
    indexVault: jest.fn(),
    syncBook: jest.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue(1),
  };
  const sync = new SyncClippings(manager as unknown as SyncManager);
  await sync.startSync('file');
  expect(get(store)).toMatchObject({
    status: 'sync:complete',
    importWarning: 'Skipped 1 unreadable My Clippings entry starting at line 6.',
    erroredJobs: [{ book: { title: 'First' }, reason: 'Error: unavailable' }],
    highlightsAdded: 1,
    syncedCount: 1,
  });
  expect(get(settingsStore).lastSyncDate).toEqual(previous);
  expect(syncCancellation.isActive).toBe(false);
  read.mockReturnValueOnce(entry('Second'));
  await sync.startSync('file');
  expect(get(store).importWarning).toBeUndefined();
  expect(get(store).erroredJobs).toEqual([]);
  expect(get(settingsStore).lastSyncDate).toBeInstanceOf(Date);
});
