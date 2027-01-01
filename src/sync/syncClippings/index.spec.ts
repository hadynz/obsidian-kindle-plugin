import { get } from 'svelte/store';

import { store } from '~/components/syncModal/store';
import { settingsStore } from '~/store';
import type SyncManager from '~/sync/syncManager';

import { syncCancellation } from '../syncCancellation';

import SyncClippings from './index';
import { openDialog } from './openDialog';

jest.mock('./openDialog', () => ({
  ...jest.requireActual<typeof import('./openDialog')>('./openDialog'),
  openDialog: jest.fn(),
}));
const sample = (text: string) => new File([text], 'my-private-file.txt');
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
  const manager = {
    indexVault: jest.fn(),
    syncBook: jest.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue(1),
  };
  const sync = new SyncClippings(manager as unknown as SyncManager);
  await sync.startSync(sample(file));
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
  await sync.startSync(sample(entry('Second')));
  expect(get(store).importWarning).toBeUndefined();
  expect(get(store).erroredJobs).toEqual([]);
  expect(get(settingsStore).lastSyncDate).toBeInstanceOf(Date);
});

it('keeps ignored and unchanged titles searchable without retaining clippings or paths', async () => {
  settingsStore.actions.setIgnoredBooks(['IGNORE']);
  try {
    const file = '\n' + entry('Ignore this') + entry('Other') + entry('Ignore this');
    const manager = { indexVault: jest.fn(), syncBook: jest.fn().mockResolvedValue(0) };
    await new SyncClippings(manager as unknown as SyncManager).startSync(sample(file));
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
  const getFile = jest.fn<Promise<File>, []>();
  const handle = {
    name: 'My Clippings.txt',
    kind: 'file' as const,
    queryPermission: jest.fn(),
    requestPermission: jest.fn(),
    getFile,
  };
  const dialog = openDialog as jest.MockedFunction<typeof openDialog>;
  const manager = { indexVault: jest.fn(), syncBook: jest.fn().mockResolvedValue(1) };
  const sync = new SyncClippings(manager as unknown as SyncManager);

  beforeEach(() => {
    jest.clearAllMocks();
    dialog.mockReset().mockResolvedValue(undefined);
    getFile.mockResolvedValue(sample(entry('Updated')));
    handle.queryPermission.mockResolvedValue('granted');
    settingsStore.actions.setRememberClippings(true);
  });
  afterEach(() => settingsStore.actions.setRememberClippings(false));

  it('reopens a fresh snapshot until disabled, without requesting write permission', async () => {
    dialog.mockResolvedValueOnce({ file: sample(entry('First')), handle });
    await sync.startSync();
    expect(get(settingsStore).clippingsFile).toBe(handle);
    await sync.startSync();
    expect(dialog).toHaveBeenCalledTimes(1);
    expect(handle.queryPermission).toHaveBeenCalledWith({ mode: 'read' });
    expect(handle.requestPermission).not.toHaveBeenCalled();
    expect(getFile).toHaveBeenCalledTimes(1);
    expect(manager.indexVault).toHaveBeenCalledTimes(2);
    expect([...get(store).run.results.values()][0].book.title).toBe('Updated');

    settingsStore.actions.setRememberClippings(false);
    expect(get(settingsStore).clippingsFile).toBeUndefined();
    dialog.mockResolvedValueOnce({ file: sample(entry('Next')) });
    await sync.startSync();
    expect(dialog).toHaveBeenLastCalledWith(false);
    expect(get(settingsStore).clippingsFile).toBeUndefined();
  });

  it.each(['denied', 'missing'])(
    'reopens the picker when %s and leaves cancel idle',
    async (reason) => {
      await settingsStore.actions.setClippingsFile(handle);
      if (reason === 'missing') getFile.mockRejectedValueOnce(Error('disconnected'));
      else handle.queryPermission.mockResolvedValueOnce('denied');
      await sync.startSync();
      expect(dialog).toHaveBeenCalledTimes(1);
      expect(manager.indexVault).not.toHaveBeenCalled();
      expect(syncCancellation.isActive).toBe(false);
      expect(get(settingsStore).clippingsFile).toBe(handle);
    }
  );

  it('asks for read access again after a restart only during import', async () => {
    await settingsStore.actions.setClippingsFile(handle);
    handle.queryPermission.mockResolvedValueOnce('prompt');
    handle.requestPermission.mockResolvedValueOnce('granted');
    await sync.startSync();
    expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'read' });
    expect(dialog).not.toHaveBeenCalled();
    expect(manager.indexVault).toHaveBeenCalledTimes(1);
  });

  it('respects forgetting the selection during a permission check', async () => {
    await settingsStore.actions.setClippingsFile(handle);
    const task = sync.startSync();
    await settingsStore.actions.setClippingsFile();
    await task;
    expect(manager.indexVault).not.toHaveBeenCalled();
    expect(dialog).not.toHaveBeenCalled();
  });

  it('does not remember a file that fails to parse', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    dialog.mockResolvedValueOnce({ file: sample('Broken\n=========='), handle });
    await sync.startSync();
    expect(get(settingsStore).clippingsFile).toBeUndefined();
    expect(manager.indexVault).not.toHaveBeenCalled();
    expect(syncCancellation.isActive).toBe(false);
  });

  it('respects an explicit file without changing the remembered selection', async () => {
    await settingsStore.actions.setClippingsFile(handle);
    await sync.startSync(sample(entry('Other')));
    expect(dialog).not.toHaveBeenCalled();
    expect(manager.indexVault).toHaveBeenCalledTimes(1);
    expect(get(settingsStore).clippingsFile).toBe(handle);
  });
});

it('allows cancellation between parsing batches before opening the vault', async () => {
  const manager = { indexVault: jest.fn(), syncBook: jest.fn() };
  const sync = new SyncClippings(manager as unknown as SyncManager);
  const work = sync.startSync(sample(entry('Book').repeat(220)));
  await Promise.resolve();
  syncCancellation.cancel();
  await work;
  expect(manager.indexVault).not.toHaveBeenCalled();
  expect(get(store).status).toBe('sync:cancelled');
});
