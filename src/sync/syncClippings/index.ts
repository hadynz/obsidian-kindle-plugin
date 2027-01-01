import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import { settingsStore } from '~/store';
import type { ClippingsHandle } from '~/store/clippingsFile';
import type { SyncManager } from '~/sync';

import { importFiles } from '../importFiles';
import { syncCancellation } from '../syncCancellation';

import { openDialog, reopen } from './openDialog';
import { parseBooks } from './parseBooks';

export default class SyncKindleClippings {
  constructor(private syncManager: SyncManager) {}

  public async startSync(file?: File): Promise<void> {
    const { rememberClippings, clippingsFile } = get(settingsStore);
    let selected: ClippingsHandle | undefined;
    if (!file && rememberClippings && clippingsFile) {
      file = await reopen(clippingsFile);
      if (get(settingsStore).clippingsFile !== clippingsFile || syncCancellation.isClosed)
        return;
    }
    if (!file) {
      try {
        const choice = await openDialog(rememberClippings);
        if (!choice) return;
        file = choice.file;
        selected = choice.handle;
      } catch {
        ee.emit(
          'syncSessionFailure',
          'Could not open My Clippings. Choose a readable text file.'
        );
        return;
      }
    }

    const selectedFile = file;
    return importFiles(this.syncManager, 'my-clippings', async (run) => {
      ee.emit('syncLog', 'Reading My Clippings file…');
      let warning: string | undefined;
      const text = await selectedFile.text();
      if (syncCancellation.isCancelled) return { bookHighlights: [] };
      const parser = parseBooks(
        text,
        (message) => {
          warning = message;
          ee.emit('syncLog', message);
        },
        ({ book, highlights }, line) => {
          const outcome = run.record(book);
          outcome.firstLine = line;
          outcome.found = highlights.length;
        }
      );
      let step = parser.next();
      while (!step.done) {
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        if (syncCancellation.isCancelled) return { bookHighlights: [] };
        step = parser.next();
      }
      const bookHighlights = step.value;
      if (
        selected &&
        get(settingsStore).rememberClippings &&
        get(settingsStore).clippingsFile === clippingsFile
      ) {
        await settingsStore.actions.setClippingsFile(selected);
        if (syncCancellation.isCancelled) return { bookHighlights: [] };
      }
      ee.emit(
        'syncLog',
        `Parsed ${bookHighlights.length} book${
          bookHighlights.length === 1 ? '' : 's'
        } from My Clippings`
      );
      return { bookHighlights, warning };
    });
  }
}
