import fs from 'fs';
import path from 'path';
import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

import { SyncRun } from '../outcomes';
import { BookMatchError } from '../syncManager/matches';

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

    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring request');
      return;
    }

    syncCancellation.start('my-clippings');

    try {
      const run = new SyncRun('my-clippings', get(settingsStore).highlightsFolder);
      ee.emit('syncSessionStart', 'my-clippings', run);

      ee.emit('syncLog', 'Reading My Clippings file…');
      let warning: string;
      let failed = false;
      const bookHighlights = parseBooks(
        clippingsFile,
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
      if (rememberSelection && get(settingsStore).rememberClippings) {
        settingsStore.actions.setClippingsPath(clippingsFile);
      }
      ee.emit(
        'syncLog',
        `Parsed ${bookHighlights.length} book${
          bookHighlights.length === 1 ? '' : 's'
        } from My Clippings`
      );
      const ignoredBooks = get(settingsStore).ignoredBooks ?? [];
      const ignoredLower = ignoredBooks
        .map((t) => t.toLowerCase().trim())
        .filter((t) => t !== '');

      const included = bookHighlights.filter(({ book }) => {
        const title = book.title.toLowerCase().trim();
        if (!ignoredLower.some((pattern) => title.includes(pattern))) return true;
        run.record(book).status = 'ignored';
        return false;
      });
      syncCancellation.setTotalCount(included.length);

      // Ignored books still count when checking for ambiguous title matches.
      const files = await this.syncManager.indexVault(
        included.length ? bookHighlights.map(({ book }) => book) : []
      );
      for (const [index, { book, highlights }] of included.entries()) {
        if (syncCancellation.isCancelled) {
          break;
        }

        ee.emit('syncBook', book, index);
        try {
          const added = await this.syncManager.syncBook(
            book,
            highlights,
            files,
            run.record(book)
          );
          if (syncCancellation.isCancelled) break;
          syncCancellation.incrementSynced();
          ee.emit('syncBookSuccess', book, highlights, added);
        } catch (error) {
          if (syncCancellation.isCancelled) break;
          failed = true;
          if (error instanceof BookMatchError) {
            ee.emit('syncBookReview', {
              book,
              highlights,
              reason: error.reason,
              candidates: error.candidates,
              folder: get(settingsStore).highlightsFolder,
            });
          } else ee.emit('syncBookFailure', book, String(error));
        }
      }

      if (syncCancellation.isCancelled) {
        syncCancellation.complete();
      } else {
        syncCancellation.reset();
        if (warning || failed) ee.emit('syncSessionPartial', warning);
        else ee.emit('syncSessionSuccess');
      }
    } catch (error) {
      if (syncCancellation.isCancelled) {
        syncCancellation.complete();
        return;
      }
      syncCancellation.reset();
      const message = `Unable to import My Clippings. ${String(error)}`;
      ee.emit('syncSessionFailure', message);
      console.error(message);
    }
  }
}
