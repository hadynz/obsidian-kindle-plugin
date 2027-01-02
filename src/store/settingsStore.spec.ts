import { get } from 'svelte/store';

import type KindlePlugin from '~/.';
import { ee } from '~/eventEmitter';
import { defaultAppearance, legacyAppearance } from '~/rendering/appearance';
import { SyncRun } from '~/sync/outcomes';

import { LocalClippingsFile } from './clippingsFile';
import { Settings, settingsStore } from './settingsStore';

const { actions } = settingsStore;

async function load(previous: Partial<Settings> | null, localPath?: string) {
  const plugin = {
    loadData: jest.fn().mockResolvedValue(previous),
    saveData: jest.fn<Promise<void>, [Settings]>().mockResolvedValue(undefined),
    app: {
      loadLocalStorage: jest.fn((key: string) =>
        key.endsWith(':clippingsPath') ? localPath : undefined
      ),
      saveLocalStorage: jest.fn(),
    },
  };
  await settingsStore.initialize(plugin as unknown as KindlePlugin);
  return plugin;
}

it('gives a new vault simple defaults and preserves the output of an existing vault', async () => {
  await load(null);
  expect(get(settingsStore).appearance).toEqual(defaultAppearance);
  expect(get(settingsStore).includeBlockIds).toBe(false);
  const previous = {
    highlightsFolder: 'Reading',
    fileTemplate: '{{ highlights }}',
    rereadDismissed: true,
  };
  await load(previous);
  expect(get(settingsStore)).toMatchObject({ ...previous, appearance: legacyAppearance });
  expect(get(settingsStore).includeBlockIds).toBe(true);
  actions.setAppearance({ cleanup: false });
  expect(get(settingsStore).appearance).toEqual({
    ...legacyAppearance,
    legacyTitle: false,
    cleanup: false,
  });
});

it('only schedules library setup for new installs and remembers the decision across reloads', async () => {
  await load({});
  expect(get(settingsStore).createLibraryOnFirstBook).toBe(false);
  const fresh = await load(null);
  actions.setHighlightsFolder('Books');
  await Promise.resolve();
  const [pending] = fresh.saveData.mock.calls[0];
  const restart = await load(pending);
  expect(get(settingsStore).createLibraryOnFirstBook).toBe(true);
  actions.finishLibrarySetup();
  await Promise.resolve();
  const [done] = restart.saveData.mock.calls[0];
  await load(done);
  expect(get(settingsStore).createLibraryOnFirstBook).toBe(false);
});

it('preserves the Live Preview preference independently of the new book default', async () => {
  await load({ appearance: defaultAppearance, hideBlockIds: false });
  expect(get(settingsStore)).toMatchObject({ includeBlockIds: true, hideBlockIds: false });
  actions.setIncludeBlockIds(false);
  await load(get(settingsStore));
  expect(get(settingsStore)).toMatchObject({ includeBlockIds: false, hideBlockIds: false });
  actions.setIncludeBlockIds(true);
  expect(get(settingsStore)).toMatchObject({ includeBlockIds: true, hideBlockIds: false });
});

it('stores inactive templates across restarts and restores each independently', async () => {
  const fileNameTemplate = '{{ title }} {{ asin }}';
  const highlightTemplate = '\n{{ text }}\n';
  const plugin = await load({ fileNameTemplate, highlightTemplate });
  actions.setTemplate('fileNameTemplate');
  actions.setTemplate('highlightTemplate');
  await new Promise((resolve) => setImmediate(resolve));
  const saves = plugin.saveData.mock.calls;
  await load(JSON.parse(JSON.stringify(saves[saves.length - 1][0])));
  expect(get(settingsStore).fileNameTemplate).toBeUndefined();
  expect(get(settingsStore).highlightTemplate).toBeUndefined();
  expect(get(settingsStore).inactiveTemplates).toEqual({
    fileNameTemplate,
    highlightTemplate,
  });

  actions.setTemplate('highlightTemplate', highlightTemplate);
  expect(get(settingsStore).inactiveTemplates).toEqual({ fileNameTemplate });
  expect(get(settingsStore).appearance).toEqual(legacyAppearance);
  actions.setTemplate('highlightTemplate', '> {{ text }}');
  actions.setTemplate('highlightTemplate');
  expect(get(settingsStore).appearance.legacyHighlight).toBe(true);
  expect(get(settingsStore).appearance.legacyCustomHighlight).toBe(false);
});

it('discards the legacy path and never syncs local file access', async () => {
  const path = '/private/My Clippings.txt';
  const plugin = await load(null, path);
  expect(plugin.app.saveLocalStorage).toHaveBeenCalledWith(
    'obsidian-kindle-plugin:clippingsPath',
    null
  );
  expect(get(settingsStore).clippingsFile).toBeUndefined();
  const file = {
    name: 'Private.txt',
    kind: 'file' as const,
    getFile: jest.fn(),
    queryPermission: jest.fn(),
    requestPermission: jest.fn(),
  };
  const save = jest.spyOn(LocalClippingsFile.prototype, 'save').mockResolvedValue(undefined);
  try {
    actions.setRememberClippings(true);
    await actions.setClippingsFile(file);
    expect(save).toHaveBeenCalledWith(file);
    expect(get(settingsStore).clippingsFile).toBe(file);
    await new Promise((resolve) => setImmediate(resolve));
    expect(JSON.stringify(plugin.saveData.mock.calls)).not.toMatch(
      /Private.txt|clippingsFile|clippingsPath/
    );
    actions.setRememberClippings(false);
    expect(save).toHaveBeenLastCalledWith(undefined);
    expect(get(settingsStore).clippingsFile).toBeUndefined();
  } finally {
    save.mockRestore();
  }
});

describe('source history', () => {
  const dates = {
    amazon: '2026-08-01T10:00:00.000Z',
    'my-clippings': '2026-08-02T11:00:00.000Z',
    'kindle-html': '2026-08-03T12:00:00.000Z',
  };

  it('keeps the shared display date without inventing a successful Amazon sync on upgrade', async () => {
    const lastSyncDate = new Date(dates.amazon);
    await load({ lastSyncMode: 'amazon', lastSyncDate });
    expect(get(settingsStore).lastSyncDate).toEqual(lastSyncDate);
    expect(get(settingsStore).lastSyncBySource).toEqual({});
    await load({ lastSyncBySource: { ...dates, amazon: 'broken' } });
    expect(get(settingsStore).lastSyncBySource.amazon).toBeUndefined();
    expect(get(settingsStore).lastSyncBySource['kindle-html']).toBe(dates['kindle-html']);
  });

  it('persists successful sources independently and ignores retries, partial and stale runs', async () => {
    const plugin = await load({ lastSyncBySource: dates });
    ee.emit('syncSessionStart', 'amazon');
    ee.emit('syncSessionPartial');
    ee.emit('syncSessionSuccess', new SyncRun('amazon', '/', 'amazon.com', true));
    ee.emit('syncSessionSuccess', new SyncRun('kindle-html', 'Previous folder'));
    expect(get(settingsStore).lastSyncBySource).toEqual(dates);
    ee.emit('syncSessionSuccess', new SyncRun('my-clippings', '/'));
    const expected = {
      ...dates,
      'my-clippings': get(settingsStore).lastSyncDate.toISOString(),
    };
    expect(expected['my-clippings']).not.toBe(dates['my-clippings']);
    await new Promise((resolve) => setImmediate(resolve));
    const saves = plugin.saveData.mock.calls;
    await load(JSON.parse(JSON.stringify(saves[saves.length - 1][0])));
    expect(get(settingsStore).lastSyncBySource).toEqual(expected);
  });

  it('invalidates Amazon history on logout and region changes, and all dates on folder changes', async () => {
    await load({ lastSyncBySource: dates, lastSyncDate: new Date(dates.amazon) });
    actions.setAmazonRegion('global');
    actions.setHighlightsFolder('/');
    expect(get(settingsStore).lastSyncBySource).toEqual(dates);
    actions.setAmazonRegion('france');
    const local = {
      'my-clippings': dates['my-clippings'],
      'kindle-html': dates['kindle-html'],
    };
    expect(get(settingsStore).lastSyncBySource).toEqual(local);
    ee.emit('syncSessionSuccess', new SyncRun('amazon', '/', 'amazon.fr'));
    expect(get(settingsStore).lastSyncBySource.amazon).toBeDefined();
    actions.logout();
    expect(get(settingsStore).lastSyncBySource).toEqual(local);
    actions.setHighlightsFolder('Another');
    expect(get(settingsStore).lastSyncBySource).toEqual({});
    expect(get(settingsStore).lastSyncDate).toBeUndefined();
  });
});

it('keeps library-wide imports opt-in for new and upgraded vaults and remembers the choice', async () => {
  await load(null);
  expect(get(settingsStore).amazonBooks).toBe('highlights');
  const plugin = await load({ amazonRegion: 'UK' });
  expect(get(settingsStore).amazonBooks).toBe('highlights');
  actions.setAmazonBooks('all');
  await Promise.resolve();
  await load(plugin.saveData.mock.calls[0][0]);
  expect(get(settingsStore).amazonBooks).toBe('all');
});

it('uses Apple Books only on fresh installs and retains the previous Amazon choice', async () => {
  await load(null);
  expect(get(settingsStore).metadata).toMatchObject({ apple: true, amazon: false });
  for (const previous of [true, false, undefined]) {
    await load({ downloadBookMetadata: previous } as Partial<Settings>);
    expect(get(settingsStore).metadata).toMatchObject({
      apple: false,
      amazon: previous !== false,
    });
  }
  actions.setMetadata({ apple: true, amazon: true, genreFormat: 'tags' });
  await load(get(settingsStore));
  expect(get(settingsStore).metadata).toMatchObject({
    apple: true,
    amazon: true,
    genreFormat: 'tags',
  });
});
