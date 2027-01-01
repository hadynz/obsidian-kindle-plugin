import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';
import { settingsStore } from '~/store';

import { importFiles } from '../importFiles';
import { SyncRun } from '../outcomes';

import SyncManager from './index';

jest.mock('~/scraper', () => ({}));

it.each(['kindle-html', 'my-clippings'] as const)(
  'keeps the Amazon recheck after a later %s import',
  async (mode) => {
    const book = {
      id: '1',
      title: 'Book',
      author: 'Writer',
      asin: 'A',
      lastAnnotatedDate: new Date(2026, 3, 1),
    };
    const files = {
      scanForSync: () => Promise.resolve([{ book, file: { path: 'Book.md' } }]),
    };
    const manager = new SyncManager(files as unknown as FileManager);
    jest.useFakeTimers().setSystemTime(new Date('2026-04-01T12:00:00Z'));
    try {
      ee.emit('syncSessionStart', 'amazon');
      ee.emit('syncSessionSuccess', new SyncRun('amazon', '/'));
      jest.setSystemTime(new Date('2026-04-05T12:00:00Z'));
      expect((await manager.planAmazonSync([book])).books).toEqual([book]);
      await importFiles(manager, mode, () => ({ bookHighlights: [] }));
      expect(get(settingsStore).lastSyncDate).toEqual(new Date());
      expect(get(settingsStore).lastSyncBySource).toMatchObject({
        amazon: '2026-04-01T12:00:00.000Z',
        [mode]: '2026-04-05T12:00:00.000Z',
      });
      expect((await manager.planAmazonSync([book])).books).toEqual([book]);
    } finally {
      jest.useRealTimers();
    }
  }
);
