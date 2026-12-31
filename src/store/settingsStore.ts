import { writable } from 'svelte/store';

import type KindlePlugin from '~/.';
import { ee } from '~/eventEmitter';
import type { AmazonAccountRegion, SyncMode } from '~/models';
import { Appearance, defaultAppearance, legacyAppearance } from '~/rendering/appearance';
import type { BookChecks } from '~/sync/syncManager/diffBooks';

export type TemplateKey = 'fileNameTemplate' | 'fileTemplate' | 'highlightTemplate';

const pathKey = 'obsidian-kindle-plugin:clippingsPath';

export type Settings = {
  appearance: Appearance;
  inactiveTemplates: Partial<Record<TemplateKey, string>>;
  includeBlockIds: boolean;
  hideBlockIds: boolean;
  rememberClippings: boolean;
  clippingsPath?: string;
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
  includeBlockIds: false,
  hideBlockIds: true,
  rememberClippings: false,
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
    const previous = (await plugin.loadData()) as Partial<Settings> | null;
    const data = { ...DEFAULT_SETTINGS, ...previous };
    // Older vaults implicitly used the original filename and note layouts.
    const appearance =
      previous && !previous.appearance
        ? legacyAppearance
        : { ...defaultAppearance, ...previous?.appearance };
    const localPath: unknown =
      data.rememberClippings && plugin.app?.loadLocalStorage?.(pathKey);

    const settings: Settings = {
      ...data,
      // Before 3.2 every vault used inline IDs, even when Live Preview hid them.
      includeBlockIds: previous?.includeBlockIds ?? previous != null,
      appearance,
      clippingsPath: typeof localPath === 'string' ? localPath : undefined,
      amazonChecks: data.amazonChecks ?? {},
      lastSyncDate: data.lastSyncDate ? new Date(data.lastSyncDate) : undefined,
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
      // Absolute paths are local to this device. Never write them into synced data.json.
      const data = {
        ...settings,
        clippingsPath: undefined,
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

  function setClippingsPath(value?: string): void {
    store.update((state) => {
      const clippingsPath = state.rememberClippings ? value : undefined;
      _plugin?.app?.saveLocalStorage?.(pathKey, clippingsPath ?? null);
      return { ...state, clippingsPath };
    });
  }

  function setRememberClippings(rememberClippings: boolean): void {
    if (!rememberClippings) setClippingsPath(undefined);
    store.update((state) => ({ ...state, rememberClippings }));
  }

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
      setTemplate,
      setAppearance,
      setClippingsPath,
      setRememberClippings,
      setIncludeBlockIds: (includeBlockIds: boolean) =>
        store.update((state) => ({ ...state, includeBlockIds })),
      setHideBlockIds: (hideBlockIds: boolean) =>
        store.update((state) => ({ ...state, hideBlockIds })),
      setFileTemplate: (value?: string) => setTemplate('fileTemplate', value),
      setFileNameTemplate: (value?: string) => setTemplate('fileNameTemplate', value),
      setHighlightTemplate: (value?: string) => setTemplate('highlightTemplate', value),
      setSyncOnBoot,
      setDownloadBookMetadata,
      setAmazonRegion,
      setIgnoredBooks,
    },
  };
};

export const settingsStore = createSettingsStore();
