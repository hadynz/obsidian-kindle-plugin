import type { App, ButtonComponent, Setting } from 'obsidian';
import { get } from 'svelte/store';

import type KindlePlugin from '~/.';
import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

import { SettingsTab } from './index';
import type { Group } from './navigation';

const mockClear = jest.fn();
const mockPartition = jest.fn<{ clearStorageData: typeof mockClear }, [string]>();
const mockWindow = jest.fn();
jest.mock('electron', () => ({
  remote: {
    session: { fromPartition: (name: string) => mockPartition(name) },
    BrowserWindow: class {
      constructor() {
        mockWindow();
      }
    },
  },
}));
jest.mock(
  'obsidian',
  () => ({
    PluginSettingTab: class {},
    Modal: class {},
    ItemView: class {},
    requireApiVersion: () => false,
  }),
  { virtual: true }
);
jest.mock('~/components/folderPicker', () => ({}));

function signOutButton() {
  const plugin = {
    manifest: { version: 'test' },
    register: jest.fn(),
    registerView: jest.fn(),
  };
  const tab = new SettingsTab(
    {} as App,
    plugin as unknown as KindlePlugin,
    {
      getKindleFiles: () => [],
    } as unknown as FileManager
  );
  const groups = tab.getSettingDefinitions() as unknown as Group[];
  const page = groups.flatMap((g) => g.items).find((item) => item.name === 'Sync');
  if (!page || !('type' in page)) throw Error('Missing sync settings');
  const row = page.items
    .flatMap((g) => g.items)
    .find((item) => item.name === 'Signed in to Amazon');
  let click: () => Promise<void>;
  const button = {
    setDisabled: jest.fn().mockReturnThis(),
    setButtonText: jest.fn().mockReturnThis(),
    onClick: (callback: typeof click) => {
      click = callback;
    },
  };
  const setting = {
    setName: jest.fn(),
    setDesc: jest.fn(),
    addButton: (setup: (b: ButtonComponent) => void) =>
      setup(button as unknown as ButtonComponent),
  };
  row.render(setting as unknown as Setting);
  return { button, click, setting };
}

it('keeps the account and enables retry after a failed clear, then signs out without opening a window', async () => {
  const { actions } = settingsStore;
  actions.login();
  const checks = { A: { checked: '2026-09-10', annotated: '2026-08-10', empty: true } };
  actions.saveAmazonChecks(get(settingsStore).amazonChecks, checks);
  const success = jest.fn();
  const failure = jest.fn();
  ee.on('logoutSuccess', success);
  ee.on('logoutFailure', failure);
  mockPartition.mockReturnValue({ clearStorageData: mockClear });
  mockClear.mockRejectedValueOnce(Error('storage busy')).mockResolvedValueOnce(undefined);
  const { button, click } = signOutButton();
  try {
    await click();
    expect(get(settingsStore).isLoggedIn).toBe(true);
    expect(get(settingsStore).amazonChecks).toBe(checks);
    expect(success).not.toHaveBeenCalled();
    expect(failure).toHaveBeenCalledTimes(1);
    expect(button.setDisabled).toHaveBeenLastCalledWith(false);
    expect(button.setButtonText).toHaveBeenLastCalledWith('Sign out');
    expect(syncCancellation.isActive).toBe(false);
    await click();
    expect(get(settingsStore).isLoggedIn).toBe(false);
    expect(get(settingsStore).amazonChecks).toEqual({});
    expect(success).toHaveBeenCalledTimes(1);
    expect(mockPartition).toHaveBeenCalledWith('persist:kindle-highlights');
    expect(mockWindow).not.toHaveBeenCalled();
  } finally {
    ee.off('logoutSuccess', success);
    ee.off('logoutFailure', failure);
  }
});

it('does not overlap a pending sign-out with a second attempt', async () => {
  settingsStore.actions.login();
  mockPartition.mockReturnValue({ clearStorageData: mockClear });
  mockClear.mockClear().mockResolvedValue(undefined);
  const { click } = signOutButton();
  const first = click();
  expect(syncCancellation.isActive).toBe(true);
  const second = click();
  await Promise.all([first, second]);
  expect(mockClear).toHaveBeenCalledTimes(1);
  expect(syncCancellation.isActive).toBe(false);
});
