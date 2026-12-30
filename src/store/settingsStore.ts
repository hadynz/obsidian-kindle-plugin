import { writable } from 'svelte/store';

import type KindlePlugin from '~/.';
import { ee } from '~/eventEmitter';
import type { AmazonAccountRegion, SyncMode } from '~/models';
import type { BookChecks } from '~/sync/syncManager/diffBooks';

type Settings = {
  amazonChecks: BookChecks;
  amazonRegion: AmazonAccountRegion;
  highlightsFolder: string;
  lastSyncDate?: Date;
  lastSyncMode: SyncMode;
  hasStartedSync?: boolean;
  isLoggedIn: boolean;
  fileTemplate?: string;
  highlightTemplate?: string;
  fileNameTemplate?: string;
  syncOnBoot: boolean;
  downloadBookMetadata: boolean;
  ignoredBooks: string[];
  rereadDismissed?: boolean;

  // Deprecated - delete eventually
  noteTemplate?: string;
  history?: string;
};

const DEFAULT_SETTINGS: Settings = {
  amazonChecks: {},
  amazonRegion: 'global',
  highlightsFolder: '/',
  lastSyncMode: 'amazon',
  hasStartedSync: false,
  isLoggedIn: false,
  syncOnBoot: false,
  downloadBookMetadata: true,
  ignoredBooks: [],
};

const createSettingsStore = () => {
  const store = writable({ ...DEFAULT_SETTINGS });
  let saving = Promise.resolve();

  let _plugin!: KindlePlugin;

  // Load settings data from disk into store
  const initialize = async (plugin: KindlePlugin): Promise<void> => {
    const data = Object.assign({}, DEFAULT_SETTINGS, await plugin.loadData()) as Settings;

    const settings: Settings = {
      ...data,
      amazonChecks: data.amazonChecks ?? {},
      lastSyncDate: data.lastSyncDate ? new Date(data.lastSyncDate) : undefined,
    };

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

  ee.on('syncSessionSuccess', (scope) => {
    if (scope === 'retry') return;
    store.update((state) => {
      state.lastSyncDate = new Date();
      return state;
    });
  });

  // Listen to any change to store, and write to disk
  store.subscribe((settings) => {
    if (_plugin) {
      // Transform settings fields for serialization
      const data = {
        ...settings,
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

  const setHighlightsFolder = (value: string) => {
    store.update((state) => {
      if (state.highlightsFolder !== value) {
        state.amazonChecks = {};
        state.lastSyncDate = undefined;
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
      state.amazonChecks = {};
      state.isLoggedIn = false;
      return state;
    });
  };

  const setHighlightTemplate = (value: string) => {
    store.update((state) => {
      state.highlightTemplate = value;
      return state;
    });
  };

  const setFileTemplate = (value: string) => {
    store.update((state) => ({ ...state, fileTemplate: value }));
  };

  const setFileNameTemplate = (value: string) => {
    store.update((state) => ({ ...state, fileNameTemplate: value }));
  };

  const setSyncOnBoot = (value: boolean) => {
    store.update((state) => {
      state.syncOnBoot = value;
      return state;
    });
  };

  const setDownloadBookMetadata = (value: boolean) => {
    store.update((state) => {
      state.downloadBookMetadata = value;
      return state;
    });
  };

  const setAmazonRegion = (value: AmazonAccountRegion) => {
    store.update((state) => {
      if (state.amazonRegion !== value) state.amazonChecks = {};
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
      dismissReread: () => store.update((state) => ({ ...state, rereadDismissed: true })),
      saveAmazonChecks,
      setHighlightsFolder,
      login,
      logout,
      setFileTemplate,
      setFileNameTemplate,
      setHighlightTemplate,
      setSyncOnBoot,
      setDownloadBookMetadata,
      setAmazonRegion,
      setIgnoredBooks,
    },
  };
};

export const settingsStore = createSettingsStore();
