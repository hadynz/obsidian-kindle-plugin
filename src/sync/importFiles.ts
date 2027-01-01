import { ee } from '~/eventEmitter';
import { ignoredTitle } from '~/ignoredBooks';
import type { BookHighlight, SyncMode } from '~/models';

import { BookMatchError } from './syncManager/matches';
import { captureImportSettings } from './importSettings';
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
  if (syncCancellation.isActive || syncCancellation.isClosed) {
    console.warn('Kindle: Sync already in progress, ignoring request');
    return;
  }

  const options = captureImportSettings();
  const ignored = ignoredTitle(options.ignoredBooks);
  const task = syncCancellation.start(mode);

  const run = new SyncRun(mode, options.highlightsFolder);
  try {
    ee.emit('syncSessionStart', mode, run);

    const { bookHighlights, warning } = await read(run);
    if (task.cancelled()) return;
    let failed = false;
    const included = bookHighlights.filter(({ book }) => {
      if (!ignored(book.title)) return true;
      run.record(book).status = 'ignored';
      return false;
    });
    syncCancellation.setTotalCount(included.length);

    // Ignored books still count when checking for ambiguous title matches.
    const files = await manager.indexVault(
      included.length ? bookHighlights.map(({ book }) => book) : [],
      options
    );
    for (const [index, { book, highlights }] of included.entries()) {
      if (task.cancelled()) {
        break;
      }

      ee.emit('syncBook', book, index);
      try {
        const added = await manager.syncBook(
          book,
          highlights,
          files,
          run.record(book),
          options
        );
        if (task.cancelled()) break;
        syncCancellation.incrementSynced();
        run.saved(book, highlights, added);
      } catch (error) {
        if (task.cancelled()) break;
        failed = true;
        if (error instanceof BookMatchError) {
          run.review({
            mode,
            book,
            highlights,
            reason: error.reason,
            candidates: error.candidates,
            folder: run.folder,
          });
        } else run.rejected(book, String(error));
      }
    }

    if (!task.cancelled()) {
      run.finish(failed, warning);
    }
  } catch (error) {
    if (task.cancelled()) return;
    const message = `Unable to import ${
      mode === 'kindle-html' ? 'Kindle HTML' : 'My Clippings'
    }. ${String(error)}`;
    run.stop(message);
    console.error(message);
  } finally {
    run.cancelled = task.cancelled();
    task.finish();
  }
}
