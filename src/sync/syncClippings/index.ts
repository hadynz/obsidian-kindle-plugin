import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

import { openDialog } from './openDialog';
import { parseBooks } from './parseBooks';

export default class SyncKindleClippings {
  constructor(private syncManager: SyncManager) {}

  public async startSync(clippingsFile?: string): Promise<void> {
    let canceled = false;
    if (typeof clippingsFile === 'undefined') {
      [clippingsFile, canceled] = await openDialog();
    }

    if (canceled) {
      return;
    }

    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring request');
      return;
    }

    syncCancellation.start('my-clippings');

    try {
      ee.emit('syncSessionStart', 'my-clippings');

      ee.emit('syncLog', 'Reading My Clippings file…');
      let warning: string;
      let failed = false;
      const bookHighlights = parseBooks(clippingsFile, (message) => {
        warning = message;
        ee.emit('syncLog', message);
      });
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
        return !ignoredLower.some((pattern) => title.includes(pattern));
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
          const added = await this.syncManager.syncBook(book, highlights, files);
          if (syncCancellation.isCancelled) break;
          syncCancellation.incrementSynced();
          ee.emit('syncBookSuccess', book, highlights, added);
        } catch (error) {
          if (syncCancellation.isCancelled) break;
          failed = true;
          ee.emit('syncBookFailure', book, String(error));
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
