import fs from 'fs';
import path from 'path';
import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';

import { importFiles } from '../importFiles';
import { syncCancellation } from '../syncCancellation';

import { openDialog } from './openDialog';
import { parseBooks } from './parseBooks';

// An ejected Kindle, moved file or replacement symlink should prompt the
// user again. The remembered path is local to this device and vault.
async function canReuse(file?: string): Promise<boolean> {
  if (
    typeof file !== 'string' ||
    !path.isAbsolute(file) ||
    path.extname(file).toLowerCase() !== '.txt'
  ) {
    return false;
  }
  try {
    if (!(await fs.promises.lstat(file)).isFile()) return false;
    await fs.promises.access(file, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export default class SyncKindleClippings {
  constructor(private syncManager: SyncManager) {}

  public async startSync(clippingsFile?: string): Promise<void> {
    let rememberSelection = false;
    if (clippingsFile === undefined) {
      const { rememberClippings, clippingsPath } = get(settingsStore);
      if (rememberClippings && (await canReuse(clippingsPath))) {
        const current = get(settingsStore);
        if (!current.rememberClippings || current.clippingsPath !== clippingsPath) return;
        clippingsFile = clippingsPath;
      } else {
        const [selected, canceled] = await openDialog();
        if (canceled || !selected) return;
        clippingsFile = selected;
        rememberSelection = rememberClippings && (await canReuse(selected));
      }
    }

    return importFiles(this.syncManager, 'my-clippings', async (run) => {
      ee.emit('syncLog', 'Reading My Clippings file…');
      let warning: string;
      const text = await fs.promises.readFile(clippingsFile, 'utf8');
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
      if (rememberSelection && get(settingsStore).rememberClippings) {
        settingsStore.actions.setClippingsPath(clippingsFile);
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
