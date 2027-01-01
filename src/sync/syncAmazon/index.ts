import { get } from 'svelte/store';

import { currentAmazonRegion } from '~/amazonRegion';
import AmazonLoginModal from '~/components/amazonLoginModal';
import { ee } from '~/eventEmitter';
import type { Book, Highlight, KindleFile } from '~/models';
import { scrapeBooks, scrapeHighlightsForBook } from '~/scraper';
import { BookExportLimitError, NotebookError } from '~/scraper/notebook';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

import { SyncRun } from '../outcomes';
import type { BookIndex } from '../syncManager/bookIndex';
import { annotationDay, BookChecks } from '../syncManager/diffBooks';
import { BookMatchError } from '../syncManager/matches';

const stoppedAt = (book: Book, error: unknown): unknown =>
  error instanceof NotebookError
    ? new NotebookError(`Sync stopped at "${book.title}"${error.place}: ${error.message}`)
    : error;

export default class SyncAmazon {
  constructor(private syncManager: SyncManager) {}

  public async startSync(retryAsins?: string[]): Promise<void> {
    if (syncCancellation.isActive) {
      console.warn('Kindle: Sync already in progress, ignoring request');
      return;
    }

    syncCancellation.start('amazon');
    try {
      const targets = retryAsins && new Set(retryAsins);
      const run = new SyncRun(
        'amazon',
        get(settingsStore).highlightsFolder,
        currentAmazonRegion().hostname,
        !!targets
      );
      ee.emit('syncSessionStart', 'amazon', run);
      if (!(await this.login()) || syncCancellation.isCancelled) return;

      ee.emit('fetchingBooks');
      const previous = get(settingsStore).amazonChecks;
      const remoteBooks = await scrapeBooks((book, page) => {
        if (!targets || targets.has(book.asin)) run.record(book).notebookPage = page;
      });
      if (syncCancellation.isCancelled) return;

      const { books: planned, files } = await this.syncManager.planAmazonSync(
        remoteBooks,
        run
      );
      // Match against the complete library before narrowing a retry to failed books.
      const books = targets ? planned.filter((book) => targets.has(book.asin)) : planned;
      if (targets && (!targets.size || targets.size !== books.length)) {
        throw new Error('The Kindle library changed. Run a full sync to check all books.');
      }
      if (syncCancellation.isCancelled) return;
      syncCancellation.setTotalCount(books.length);
      ee.emit('fetchingBooksSuccess', books);
      // Keep only entries in this complete notebook. Flush once per run, also
      // when interrupted, so already finished books need not be fetched again.
      const checks: BookChecks = Object.create(null) as BookChecks;
      for (const { asin } of remoteBooks) {
        if (Object.prototype.hasOwnProperty.call(previous, asin))
          checks[asin] = previous[asin];
      }
      let failed: number;
      try {
        failed = await this.syncBooks(books, files, checks, run);
      } finally {
        settingsStore.actions.saveAmazonChecks(previous, checks);
      }
      if (syncCancellation.isCancelled) return;
      if (get(settingsStore).amazonChecks !== checks)
        throw new Error('Amazon sync settings changed. Run a full sync again.');
      if (failed) ee.emit('syncSessionPartial');
      else ee.emit('syncSessionSuccess', run);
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
      if (!syncCancellation.isCancelled) ee.emit('resyncComplete', file, diffs.length);
    } catch (error) {
      if (!syncCancellation.isCancelled)
        ee.emit('resyncFailure', file, String(stoppedAt(file.book, error)));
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

  private async syncBooks(
    books: Book[],
    files: BookIndex<KindleFile>,
    checks: BookChecks,
    run: SyncRun
  ): Promise<number> {
    let failed = 0;
    for (const [index, book] of books.entries()) {
      if (syncCancellation.isCancelled) {
        break;
      }

      const outcome = run.record(book);
      let highlights: Highlight[];
      try {
        // Never let an earlier successful check hide a failed or interrupted retry.
        checks[book.asin] = null;
        ee.emit('syncBook', book, index);
        const checked = new Date().toISOString().slice(0, 10);
        let skipped = false;

        highlights = await scrapeHighlightsForBook(
          book,
          () => syncCancellation.isCancelled,
          (count) => {
            outcome.unavailable = count;
            skipped = true;
          }
        );
        if (syncCancellation.isCancelled) break;
        outcome.found = highlights.length;
        const added = await this.syncManager.syncBook(book, highlights, files, outcome);
        if (syncCancellation.isCancelled) break;

        const annotated = annotationDay(book.lastAnnotatedDate);
        if (annotated && !skipped) {
          // No-op checks deliberately leave old note properties alone.
          const local = added
            ? annotated
            : annotationDay(files.find(book)?.book?.lastAnnotatedDate);
          checks[book.asin] = {
            annotated,
            checked,
            empty: highlights.length === 0,
            ...(local === annotated ? {} : { noteDate: local }),
          };
        }
        syncCancellation.incrementSynced();
        ee.emit('syncBookSuccess', book, highlights, added);

        if (index < books.length - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 100));
        }
      } catch (error) {
        if (syncCancellation.isCancelled) break;
        if (error instanceof NotebookError && !(error instanceof BookExportLimitError)) {
          run.fail(book, error.message);
          throw stoppedAt(book, error);
        }
        failed++;
        if (error instanceof BookMatchError) {
          ee.emit('syncBookReview', {
            book,
            highlights,
            reason: error.reason,
            candidates: error.candidates,
            folder: get(settingsStore).highlightsFolder,
          });
          continue;
        }
        ee.emit(
          'syncBookFailure',
          book,
          error instanceof BookExportLimitError ? error.reason : String(error)
        );
      }
    }
    return failed;
  }
}
