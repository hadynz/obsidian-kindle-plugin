import fs from 'fs';
import path from 'path';
import { get } from 'svelte/store';

import { store } from '~/components/syncModal/store';
import { settingsStore } from '~/store';
import type SyncManager from '~/sync/syncManager';

import { syncCancellation } from '../syncCancellation';

import SyncClippings from './index';
import { openDialog } from './openDialog';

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
  const read = jest.spyOn(fs.promises, 'readFile').mockResolvedValueOnce(file);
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
  expect([...get(store).run.results.values()]).toMatchObject([
    {
      book: { title: 'First' },
      status: 'failed',
      found: 1,
      firstLine: 1,
      reason: 'Error: unavailable',
    },
    { book: { title: 'Second' }, status: 'updated', added: 1, found: 1, firstLine: 8 },
  ]);
  expect(get(settingsStore).lastSyncDate).toEqual(previous);
  expect(syncCancellation.isActive).toBe(false);
  read.mockResolvedValueOnce(entry('Second'));
  await sync.startSync('file');
  expect(get(store).importWarning).toBeUndefined();
  expect(get(store).erroredJobs).toEqual([]);
  expect(get(settingsStore).lastSyncDate).toBeInstanceOf(Date);
});

it('keeps ignored and unchanged titles searchable without retaining clippings or paths', async () => {
  settingsStore.actions.setIgnoredBooks(['IGNORE']);
  try {
    const file = '\n' + entry('Ignore this') + entry('Other') + entry('Ignore this');
    jest.spyOn(fs.promises, 'readFile').mockResolvedValueOnce(file);
    const manager = { indexVault: jest.fn(), syncBook: jest.fn().mockResolvedValue(0) };
    await new SyncClippings(manager as unknown as SyncManager).startSync(
      'my-private-file.txt'
    );
    const run = get(store).run;
    const rows = [...run.results.values()];
    expect(rows).toMatchObject([
      { book: { title: 'Ignore this' }, status: 'ignored', firstLine: 2, found: 1 },
      { book: { title: 'Other' }, status: 'unchanged', firstLine: 7, found: 1, added: 0 },
    ]);
    expect(manager.syncBook).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(rows)).not.toMatch(/Excerpt|my-private-file/);
  } finally {
    settingsStore.actions.setIgnoredBooks([]);
  }
});

describe('remembered My Clippings selection', () => {
  const sample = path.resolve(__dirname, '../../../scripts/obsidian/clippings.txt');
  const dialog = openDialog as jest.MockedFunction<typeof openDialog>;
  const manager = { indexVault: jest.fn(), syncBook: jest.fn().mockResolvedValue(1) };
  const sync = new SyncClippings(manager as unknown as SyncManager);

  beforeEach(() => {
    jest.clearAllMocks();
    dialog.mockReset().mockResolvedValue(['', true]);
    settingsStore.actions.setRememberClippings(true);
  });
  afterEach(() => settingsStore.actions.setRememberClippings(false));

  it('reuses a readable text file after a successful selection until disabled', async () => {
    dialog.mockResolvedValueOnce([sample, false]);
    await sync.startSync();
    expect(get(settingsStore).clippingsPath).toBe(sample);
    await sync.startSync();
    expect(dialog).toHaveBeenCalledTimes(1);
    expect(manager.indexVault).toHaveBeenCalledTimes(2);

    settingsStore.actions.setRememberClippings(false);
    expect(get(settingsStore).clippingsPath).toBeUndefined();
    dialog.mockResolvedValueOnce([sample, false]);
    await sync.startSync();
    expect(dialog).toHaveBeenCalledTimes(2);
    expect(get(settingsStore).clippingsPath).toBeUndefined();
  });

  it.each(['relative.txt', __filename, sample + '.missing.txt'])(
    'falls back to the picker for %s without starting a sync on cancel',
    async (file) => {
      settingsStore.actions.setClippingsPath(file);
      await sync.startSync();
      expect(dialog).toHaveBeenCalledTimes(1);
      expect(manager.indexVault).not.toHaveBeenCalled();
      expect(syncCancellation.isActive).toBe(false);
      expect(get(settingsStore).clippingsPath).toBe(file);
      dialog.mockResolvedValueOnce([sample, false]);
      await sync.startSync();
      expect(get(settingsStore).clippingsPath).toBe(sample);
    }
  );

  it('does not remember a file that fails to parse', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(fs.promises, 'readFile').mockResolvedValueOnce('Broken\n==========');
    dialog.mockResolvedValueOnce([sample, false]);
    await sync.startSync();
    expect(get(settingsStore).clippingsPath).toBeUndefined();
    expect(manager.indexVault).not.toHaveBeenCalled();
    expect(syncCancellation.isActive).toBe(false);
  });

  it('respects an explicit file without changing the remembered path', async () => {
    const previous = sample + '.missing.txt';
    settingsStore.actions.setClippingsPath(previous);
    await sync.startSync(sample);
    expect(dialog).not.toHaveBeenCalled();
    expect(manager.indexVault).toHaveBeenCalledTimes(1);
    expect(get(settingsStore).clippingsPath).toBe(previous);
  });
});

it('allows cancellation between parsing batches before opening the vault', async () => {
  jest.spyOn(fs.promises, 'readFile').mockResolvedValueOnce(entry('Book').repeat(220));
  const manager = { indexVault: jest.fn(), syncBook: jest.fn() };
  const sync = new SyncClippings(manager as unknown as SyncManager);
  const work = sync.startSync('file');
  await Promise.resolve();
  syncCancellation.cancel();
  await work;
  expect(manager.indexVault).not.toHaveBeenCalled();
  expect(get(store).status).toBe('sync:cancelled');
});
