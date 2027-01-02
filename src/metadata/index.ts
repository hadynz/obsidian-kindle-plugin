import type { App } from 'obsidian';
import { writable } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';
import { settingsStore } from '~/store';

import type { Catalogue } from './catalogue';
import { MetadataQueue, Progress } from './queue';

const state = writable<Progress>({
  apple: false,
  provider: 'Off',
  total: 0,
  completed: 0,
  failed: [],
  unmatched: [],
  paused: false,
});
let queue: MetadataQueue | undefined;
let openSettings: (() => void) | undefined;

export const metadata = {
  subscribe: state.subscribe,
  pause: (): void => queue?.pause(true),
  resume: (): void => queue?.pause(false),
  retry: (): void => queue?.refresh(true),
  refresh: (): void => queue?.refresh(),
  settings: (): void => openSettings?.(),
  start(app: App, files: FileManager, catalogue: Catalogue, open: () => void): () => void {
    openSettings = open;
    const active = new MetadataQueue(app, () => files.getKindleFiles(), catalogue, state.set);
    queue = active;
    // A large import can finish before Obsidian has indexed the last note.
    // Recheck once when indexing settles, never for each property write.
    let awaitingIndex = false;
    const scan = () => {
      awaitingIndex = true;
      active.schedule();
    };
    const resolved = app.metadataCache.on('resolved', () => {
      if (awaitingIndex) active.schedule();
      awaitingIndex = false;
    });
    const unsubscribe = settingsStore.subscribe((settings) => active.configure(settings));
    awaitingIndex = active.resuming;
    const events = [
      'syncSessionSuccess',
      'syncSessionPartial',
      'matchesReviewed',
      'syncCancelled',
      'resyncComplete',
    ] as const;
    for (const event of events) ee.on(event, scan);
    return () => {
      app.metadataCache.offref(resolved);
      active.stop();
      unsubscribe();
      for (const event of events) ee.off(event, scan);
      queue = undefined;
      openSettings = undefined;
    };
  },
};
