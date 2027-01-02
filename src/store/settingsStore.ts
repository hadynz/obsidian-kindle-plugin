import { get, writable } from 'svelte/store';

import type KindlePlugin from '~/.';
import { ee } from '~/eventEmitter';
import { MetadataOptions, metadataOptions } from '~/metadata/options';
import type { AmazonAccountRegion, HighlightFilename, SyncMode } from '~/models';
import { Appearance, defaultAppearance, legacyAppearance } from '~/rendering/appearance';
import type { BookChecks } from '~/sync/syncManager/diffBooks';
import type { SavedMatch } from '~/sync/syncManager/matches';

import { ClippingsHandle, LocalClippingsFile } from './clippingsFile';

export type TemplateKey =
  | 'fileNameTemplate'
  | 'fileTemplate'
  | 'highlightTemplate'
  | 'individualTemplate';

export type Settings = {
  appearance: Appearance;
  inactiveTemplates: Partial<Record<TemplateKey, string>>;
  createLibraryOnFirstBook: boolean;
  individualHighlights: boolean;
  highlightFilename: HighlightFilename;
  includeBlockIds: boolean;
  hideBlockIds: boolean;
  rememberClippings: boolean;
  clippingsFile?: ClippingsHandle;
  amazonChecks: BookChecks;
  bookMatches: SavedMatch[];
  amazonRegion: AmazonAccountRegion;
  amazonBooks: 'highlights' | 'all';
  highlightsFolder: string;
  // Shelf activity includes single-note resyncs. Only completed imports
  // supply a source-specific timestamp suitable for planning a library sync.
  lastSyncDate?: Date;
  lastSyncBySource: Partial<Record<SyncMode, string>>;
  lastSyncMode: SyncMode;
  hasStartedSync?: boolean;
  isLoggedIn: boolean;
  fileTemplate?: string;
  highlightTemplate?: string;
  individualTemplate?: string;
  fileNameTemplate?: string;
  syncOnBoot: boolean;
  metadata: MetadataOptions;
  ignoredBooks: string[];
  rereadDismissed?: boolean;

  // Deprecated - delete eventually
  noteTemplate?: string;
  history?: string;
};

// Previewing and saving an edited template must use identical whitespace rules.
// Restoring a pre-Studio template keeps its original trimming behaviour.
export function withTemplate(state: Settings, key: TemplateKey, value?: string): Settings {
  const edited = value && value !== (state[key] ?? state.inactiveTemplates[key]);
  const appearance =
    key === 'highlightTemplate' && edited
      ? { ...state.appearance, legacyCustomHighlight: false }
      : state.appearance;
  return { ...state, appearance, [key]: value };
}

const DEFAULT_SETTINGS: Settings = {
  appearance: defaultAppearance,
  inactiveTemplates: {},
  createLibraryOnFirstBook: false,
  individualHighlights: false,
  highlightFilename: 'book',
  includeBlockIds: false,
  hideBlockIds: true,
  rememberClippings: false,
  amazonChecks: {},
  bookMatches: [],
  amazonRegion: 'global',
  amazonBooks: 'highlights',
  highlightsFolder: '/',
  lastSyncMode: 'amazon',
  lastSyncBySource: {},
  hasStartedSync: false,
  isLoggedIn: false,
  syncOnBoot: false,
  metadata: metadataOptions({}),
  ignoredBooks: [],
};

function readSyncHistory(saved: Settings['lastSyncBySource']): Settings['lastSyncBySource'] {
  const history: Settings['lastSyncBySource'] = {};
  for (const mode of ['amazon', 'my-clippings', 'kindle-html'] as const) {
    const value = saved?.[mode];
    if (typeof value === 'string' && new Date(value).toJSON() === value) history[mode] = value;
  }
  return history;
}

function clearAmazonHistory(state: Settings): void {
  state.amazonChecks = {};
  state.lastSyncBySource = { ...state.lastSyncBySource };
  delete state.lastSyncBySource.amazon;
}

const createSettingsStore = () => {
  const store = writable({ ...DEFAULT_SETTINGS });
  let saving = Promise.resolve();

  let localFile: LocalClippingsFile | undefined;
  let _plugin: KindlePlugin | undefined;

  // Load settings data from disk into store
  const initialize = async (plugin: KindlePlugin): Promise<void> => {
    const previous = (await plugin.loadData()) as
      | (Partial<Settings> & { downloadBookMetadata?: boolean })
      | null;
    const data = { ...DEFAULT_SETTINGS, ...previous, metadata: metadataOptions(previous) };
    delete data.downloadBookMetadata;
    // Older vaults implicitly used the original filename and note layouts.
    const appearance =
      previous && !previous.appearance
        ? legacyAppearance
        : { ...defaultAppearance, ...previous?.appearance };
    localFile = new LocalClippingsFile(plugin.app);
    const clippingsFile = await localFile.load(data.rememberClippings);

    const settings: Settings = {
      ...data,
      amazonBooks: previous?.amazonBooks === 'all' ? 'all' : 'highlights',
      // Only a fresh install opts in. Keep the pending setup across restarts
      // if the reader changes settings before the first import.
      createLibraryOnFirstBook: previous?.createLibraryOnFirstBook ?? previous == null,
      individualHighlights: previous?.individualHighlights === true,
      highlightFilename: previous?.highlightFilename === 'location' ? 'location' : 'book',
      // Before 3.2 every vault used inline IDs, even when Live Preview hid them.
      includeBlockIds: previous?.includeBlockIds ?? previous != null,
      appearance,
      clippingsFile,
      amazonChecks: data.amazonChecks ?? {},
      bookMatches: Array.isArray(data.bookMatches)
        ? data.bookMatches.filter(
            (rule) =>
              rule &&
              typeof rule.source === 'string' &&
              typeof rule.target === 'string' &&
              typeof rule.path === 'string' &&
              typeof rule.folder === 'string' &&
              typeof rule.title === 'string' &&
              typeof rule.pinned === 'boolean' &&
              typeof rule.separate === 'boolean'
          )
        : [],
      lastSyncDate: data.lastSyncDate ? new Date(data.lastSyncDate) : undefined,
      // Older versions saved one date for all sources. lastSyncMode only
      // identifies the last attempt, so we cannot attribute that date.
      lastSyncBySource: readSyncHistory(data.lastSyncBySource),
    };

    _plugin = undefined;
    store.set(settings);
    _plugin = plugin;
  };

  ee.on('resyncComplete', () => {
    store.update((state) => {
      state.lastSyncDate = new Date();
      return state;
    });
  });

  ee.on('syncSessionStart', (mode) => {
    store.update((state) => {
      state.lastSyncMode = mode;
      state.hasStartedSync = true;
      return state;
    });
  });

  ee.on('syncSessionSuccess', (run) => {
    if (run.retry || run.folder !== get(store).highlightsFolder) return;
    const completed = new Date();
    store.update((state) => ({
      ...state,
      lastSyncDate: completed,
      lastSyncBySource: { ...state.lastSyncBySource, [run.mode]: completed.toISOString() },
    }));
  });

  // Listen to any change to store, and write to disk
  store.subscribe((settings) => {
    if (_plugin) {
      // Transform settings fields for serialization
      // File handles are local to this device. Never sync them in data.json.
      const data = {
        ...settings,
        clippingsFile: undefined,
        lastSyncDate: settings.lastSyncDate ? settings.lastSyncDate.toJSON() : undefined,
      };

      // A slow earlier write must not replace the check results from a later one.
      const plugin = _plugin;
      saving = saving
        .then(() => plugin.saveData(data))
        .catch((err) => console.error(`Error saving settings: ${String(err)}`));
    }
  });

  const saveAmazonChecks = (previous: BookChecks, checks: BookChecks) => {
    // A folder, store or account change during a run invalidates the snapshot.
    store.update((state) =>
      state.amazonChecks === previous ? { ...state, amazonChecks: checks } : state
    );
  };

  function setBookMatch(rule: SavedMatch, forget = false) {
    store.update((state) => {
      const bookMatches = state.bookMatches.filter(
        (r) => r.source !== rule.source || r.folder !== rule.folder
      );
      if (!forget) bookMatches.push(rule);
      const amazonChecks = { ...state.amazonChecks };
      if (rule.source.startsWith('asin:')) amazonChecks[rule.source.slice(5)] = null;
      return { ...state, bookMatches, amazonChecks };
    });
  }

  const setHighlightsFolder = (value: string) => {
    store.update((state) => {
      if (state.highlightsFolder !== value) {
        state.amazonChecks = {};
        state.lastSyncDate = undefined;
        state.lastSyncBySource = {};
      }
      state.highlightsFolder = value;
      return state;
    });
  };

  const login = () => {
    store.update((state) => {
      state.isLoggedIn = true;
      return state;
    });
  };

  const logout = () => {
    store.update((state) => {
      clearAmazonHistory(state);
      state.isLoggedIn = false;
      return state;
    });
  };

  function setTemplate(key: TemplateKey, value?: string): void {
    store.update((state) => {
      const inactiveTemplates = { ...state.inactiveTemplates };
      if (value) delete inactiveTemplates[key];
      else if (state[key]) inactiveTemplates[key] = state[key];
      return { ...withTemplate(state, key, value || undefined), inactiveTemplates };
    });
  }

  function setAppearance(patch: Partial<Appearance>): void {
    store.update((state) => {
      const appearance = { ...state.appearance, ...patch };
      if ('format' in patch || 'cleanup' in patch) appearance.legacyTitle = false;
      if ('style' in patch || 'separator' in patch || 'link' in patch || 'personal' in patch)
        appearance.legacyHighlight = false;
      return { ...state, appearance };
    });
  }

  function setClippingsFile(file?: ClippingsHandle): Promise<void> {
    const clippingsFile = get(store).rememberClippings ? file : undefined;
    store.update((state) => ({ ...state, clippingsFile }));
    return localFile?.save(clippingsFile) ?? Promise.resolve();
  }

  function setRememberClippings(rememberClippings: boolean): void {
    if (!rememberClippings) void setClippingsFile();
    store.update((state) => ({ ...state, rememberClippings }));
  }

  const setSyncOnBoot = (value: boolean) => {
    store.update((state) => {
      state.syncOnBoot = value;
      return state;
    });
  };

  const setMetadata = (patch: Partial<MetadataOptions>) => {
    store.update((state) => ({ ...state, metadata: { ...state.metadata, ...patch } }));
  };

  const setAmazonRegion = (value: AmazonAccountRegion) => {
    if (get(store).amazonRegion !== value) ee.emit('amazonRegionChanged');
    store.update((state) => {
      if (state.amazonRegion !== value) clearAmazonHistory(state);
      state.amazonRegion = value;
      return state;
    });
  };

  const setIgnoredBooks = (value: string[]) => {
    store.update((state) => {
      state.ignoredBooks = value;
      return state;
    });
  };

  return {
    store,
    subscribe: store.subscribe,
    initialize,
    actions: {
      finishLibrarySetup: () =>
        store.update((state) => ({ ...state, createLibraryOnFirstBook: false })),
      dismissReread: () => store.update((state) => ({ ...state, rereadDismissed: true })),
      saveAmazonChecks,
      setBookMatch,
      setHighlightsFolder,
      login,
      logout,
      setTemplate,
      setAppearance,
      setClippingsFile,
      setRememberClippings,
      setIndividualHighlights: (individualHighlights: boolean) =>
        store.update((state) => ({ ...state, individualHighlights })),
      setHighlightFilename: (highlightFilename: HighlightFilename) =>
        store.update((state) => ({ ...state, highlightFilename })),
      setIncludeBlockIds: (includeBlockIds: boolean) =>
        store.update((state) => ({ ...state, includeBlockIds })),
      setHideBlockIds: (hideBlockIds: boolean) =>
        store.update((state) => ({ ...state, hideBlockIds })),
      setFileTemplate: (value?: string) => setTemplate('fileTemplate', value),
      setFileNameTemplate: (value?: string) => setTemplate('fileNameTemplate', value),
      setHighlightTemplate: (value?: string) => setTemplate('highlightTemplate', value),
      setSyncOnBoot,
      setMetadata,
      setAmazonRegion,
      setAmazonBooks: (amazonBooks: Settings['amazonBooks']) =>
        store.update((state) => ({ ...state, amazonBooks })),
      setIgnoredBooks,
    },
  };
};

export const settingsStore = createSettingsStore();
