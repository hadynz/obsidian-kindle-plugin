import type { App, PluginManifest } from 'obsidian';

import { ee } from '~/eventEmitter';
import { syncCancellation } from '~/sync/syncCancellation';

import KindlePlugin from './index';

const mockStart = jest.fn();
const mockStatus = jest.fn();
let mockSync: (state: { status: string }) => void;
let mockProgress: (state: { total: number; completed: number; paused?: boolean }) => void;
const mockUnsubscribe = jest.fn();

jest.mock(
  'obsidian',
  () => ({
    Plugin: class {
      app = { workspace: { on: jest.fn(), onLayoutReady: jest.fn() } };
      manifest = { dir: 'plugin' };
      addRibbonIcon = () => ({ toggleClass: jest.fn(), removeClass: jest.fn() });
      addStatusBarItem = () => ({
        addClass: jest.fn(),
        onClickEvent: jest.fn(),
        setText: mockStatus,
      });
      registerEvent = jest.fn();
      addCommand = jest.fn();
      addSettingTab = jest.fn();
    },
    addIcon: jest.fn(),
  }),
  { virtual: true }
);
jest.mock('~/assets/kindleIcon.svg', () => 'kindle');
jest.mock('~/components/confirmDeleteModal', () => ({}));
jest.mock('~/components/syncModal', () => jest.fn());
jest.mock('~/components/syncModal/store', () => ({
  store: {
    subscribe: (read: typeof mockSync) => {
      mockSync = read;
      read({ status: 'idle' });
      return mockUnsubscribe;
    },
  },
}));
jest.mock('~/fileManager', () => jest.fn());
jest.mock('~/settings/pages/metadata', () => ({}));
jest.mock('~/metadata', () => ({
  metadata: {
    start: () => jest.fn(),
    subscribe: (read: typeof mockProgress) => {
      mockProgress = read;
      read({ total: 0, completed: 0 });
      return jest.fn();
    },
  },
}));
jest.mock('~/settings', () => ({ SettingsTab: jest.fn() }));
jest.mock('~/settings/migration', () => ({}));
jest.mock('~/notifications', () => ({ registerNotifications: jest.fn() }));
jest.mock('~/store', () => ({
  initializeStores: jest.fn(),
  settingsStore: {
    subscribe: (read: (s: { syncOnBoot: boolean }) => void) => {
      read({ syncOnBoot: true });
      return jest.fn();
    },
  },
}));
jest.mock('~/sync', () => ({
  ...jest.requireActual<typeof import('./sync/syncCancellation')>('./sync/syncCancellation'),
  SyncManager: jest.fn(),
  SyncClippings: jest.fn(),
  SyncAmazon: jest.fn(() => ({ startSync: mockStart })),
}));

it('unloads before startup, cancels the running task and then removes listeners', async () => {
  jest.useFakeTimers();
  try {
    const plugin = new KindlePlugin({} as App, {} as PluginManifest);
    await plugin.onload();
    mockProgress({ completed: 3, total: 10 });
    expect(mockStatus).toHaveBeenLastCalledWith('Kindle: Metadata 3/10');
    mockSync({ status: 'sync:fetching-books' });
    mockProgress({ completed: 4, total: 10, paused: true });
    expect(mockStatus).toHaveBeenLastCalledWith('Kindle: Loading library…');
    mockSync({ status: 'idle' });
    expect(mockStatus).toHaveBeenLastCalledWith('Kindle: Metadata paused 4/10');
    mockProgress({ completed: 10, total: 10 });
    expect(mockStatus).toHaveBeenLastCalledWith('');
    const task = syncCancellation.start('amazon');
    const interrupted = jest.fn();
    ee.on('syncCancelRequested', interrupted);
    plugin.onunload();
    jest.runAllTimers();
    expect(mockStart).not.toHaveBeenCalled();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(interrupted).toHaveBeenCalledTimes(1);
    expect(task.cancelled()).toBe(true);
    expect(ee.listenerCount('syncCancelRequested')).toBe(0);
    task.finish();
  } finally {
    jest.useRealTimers();
  }
});
