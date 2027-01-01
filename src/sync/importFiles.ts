import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type { BookHighlight, SyncMode } from '~/models';
import { settingsStore } from '~/store';

import { BookMatchError } from './syncManager/matches';
import { SyncRun } from './outcomes';
import { syncCancellation } from './syncCancellation';
import type SyncManager from './syncManager';

type Batch = { bookHighlights: BookHighlight[]; warning?: string };

// Parse the entire selection before matching so ambiguous books, even ignored
// ones, participate in the same vault index. Only one import can run at a time.
export async function importFiles(
  manager: SyncManager,
  mode: Exclude<SyncMode, 'amazon'>,
  read: (run: SyncRun) => Batch | Promise<Batch>
): Promise<void> {
  if (syncCancellation.isActive) {
    console.warn('Kindle: Sync already in progress, ignoring request');
    return;
  }

  syncCancellation.start(mode);

  try {
    const run = new SyncRun(mode, get(settingsStore).highlightsFolder);
    ee.emit('syncSessionStart', mode, run);

    const { bookHighlights, warning } = await read(run);
    if (syncCancellation.isCancelled) {
      syncCancellation.complete();
      return;
    }
    let failed = false;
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
    const files = await manager.indexVault(
      included.length ? bookHighlights.map(({ book }) => book) : []
    );
    for (const [index, { book, highlights }] of included.entries()) {
      if (syncCancellation.isCancelled) {
        break;
      }

      ee.emit('syncBook', book, index);
      try {
        const added = await manager.syncBook(book, highlights, files, run.record(book));
        if (syncCancellation.isCancelled) break;
        syncCancellation.incrementSynced();
        ee.emit('syncBookSuccess', book, highlights, added);
      } catch (error) {
        if (syncCancellation.isCancelled) break;
        failed = true;
        if (error instanceof BookMatchError) {
          ee.emit('syncBookReview', {
            mode,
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
      else ee.emit('syncSessionSuccess', run);
    }
  } catch (error) {
    if (syncCancellation.isCancelled) {
      syncCancellation.complete();
      return;
    }
    syncCancellation.reset();
    const message = `Unable to import ${
      mode === 'kindle-html' ? 'Kindle HTML' : 'My Clippings'
    }. ${String(error)}`;
    ee.emit('syncSessionFailure', message);
    console.error(message);
  }
}
