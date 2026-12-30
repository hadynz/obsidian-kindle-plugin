import AmazonLoginModal from '~/components/amazonLoginModal';
import { ee } from '~/eventEmitter';
import type { Book, KindleFile } from '~/models';
import { scrapeBooks, scrapeHighlightsForBook } from '~/scraper';
import { NotebookError } from '~/scraper/notebook';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

import type { BookIndex } from '../syncManager/bookIndex';

export default class SyncAmazon {
  constructor(private syncManager: SyncManager) {}

  public async startSync(): Promise<void> {
    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring request');
      return;
    }

    syncCancellation.start('amazon');
    try {
      ee.emit('syncSessionStart', 'amazon');
      if (!(await this.login()) || syncCancellation.isCancelled) return;

      ee.emit('fetchingBooks');
      const remoteBooks = await scrapeBooks();
      if (syncCancellation.isCancelled) return;

      const { books, files } = await this.syncManager.planAmazonSync(remoteBooks);
      if (syncCancellation.isCancelled) return;
      syncCancellation.setTotalCount(books.length);
      ee.emit('fetchingBooksSuccess', books, remoteBooks);
      const failed = await this.syncBooks(books, files);
      if (syncCancellation.isCancelled) return;
      if (failed) ee.emit('syncSessionPartial');
      else ee.emit('syncSessionSuccess');
    } catch (error) {
      if (!syncCancellation.isCancelled) ee.emit('syncSessionFailure', String(error));
    } finally {
      if (syncCancellation.isCancelled) syncCancellation.complete();
      else syncCancellation.reset();
    }
  }

  public async resync(file: KindleFile): Promise<void> {
    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring resync request');
      return;
    }

    syncCancellation.start('amazon');
    try {
      ee.emit('resyncBook', file);
      if (!(await this.login()) || syncCancellation.isCancelled) return;
      // The note already identifies the book. Don't download the entire list.
      const highlights = await scrapeHighlightsForBook(file.book);
      if (syncCancellation.isCancelled) return;
      const diffs = await this.syncManager.resyncBook(file, file.book, highlights);
      ee.emit('resyncComplete', file, diffs.length);
    } catch (error) {
      if (!syncCancellation.isCancelled) ee.emit('resyncFailure', file, String(error));
    } finally {
      if (syncCancellation.isCancelled) syncCancellation.complete();
      else syncCancellation.reset();
    }
  }

  private async login(): Promise<boolean> {
    ee.emit('startLogin');

    const modal = new AmazonLoginModal();
    const success = await modal.doLogin();

    ee.emit('loginComplete', success);

    return success;
  }

  private async syncBooks(books: Book[], files: BookIndex<KindleFile>): Promise<number> {
    let failed = 0;
    for (const [index, book] of books.entries()) {
      if (syncCancellation.isCancelled) {
        break;
      }

      try {
        ee.emit('syncBook', book, index);

        const highlights = await scrapeHighlightsForBook(
          book,
          () => syncCancellation.isCancelled
        );
        if (syncCancellation.isCancelled) break;
        await this.syncManager.syncBook(book, highlights, files);
        if (syncCancellation.isCancelled) break;

        syncCancellation.incrementSynced();
        ee.emit('syncBookSuccess', book, highlights);

        if (index < books.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      } catch (error) {
        if (syncCancellation.isCancelled) break;
        if (error instanceof NotebookError) throw error;
        failed++;
        ee.emit('syncBookFailure', book, String(error));
      }
    }
    return failed;
  }
}
