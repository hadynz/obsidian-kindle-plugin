import { get } from 'svelte/store';

import type { AmazonAccount } from '~/amazonRegion';
import AmazonLoginModal from '~/components/amazonLoginModal';
import { ee } from '~/eventEmitter';
import type { Book, Highlight, KindleFile } from '~/models';
import { kindleLibrary, scrapeBooks, scrapeHighlightsForBook } from '~/scraper';
import { BookExportLimitError, NotebookError } from '~/scraper/notebook';
import { settingsStore } from '~/store';
import type { SyncManager } from '~/sync';
import { syncCancellation } from '~/sync/syncCancellation';

import { captureImportSettings, ImportSettings } from '../importSettings';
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
    if (syncCancellation.isActive || syncCancellation.isClosed) {
      console.warn('Kindle: Sync already in progress, ignoring request');
      return;
    }

    const options = captureImportSettings();
    const { region } = options;
    const task = syncCancellation.start('amazon');
    const targets = retryAsins && new Set(retryAsins);
    const run = new SyncRun('amazon', options.highlightsFolder, region.hostname, !!targets);
    try {
      ee.emit('syncSessionStart', 'amazon', run);
      if (!(await this.login(region)) || task.cancelled()) return;

      ee.emit('fetchingBooks');
      const previous = get(settingsStore).amazonChecks;
      const remoteBooks = await scrapeBooks((book, page) => {
        if (!targets || targets.has(book.asin)) run.record(book).notebookPage = page;
      }, region);
      if (task.cancelled()) return;

      let warning: string | undefined;
      if (options.amazonBooks === 'all') {
        try {
          const library = await kindleLibrary(region, task.cancelled);
          if (task.cancelled()) return;
          // Notebook wins overlaps and retains annotations from returned books.
          for (const book of remoteBooks)
            book.amazonSource = library.delete(book.asin) ? 'both' : 'notebook';
          for (const book of library.values()) {
            remoteBooks.push(book);
            if (!targets || targets.has(book.asin)) run.record(book);
          }
        } catch {
          if (task.cancelled()) return;
          warning =
            'Could not load the full Kindle library. Only Kindle Notebook was checked. Retry sync to include books without highlights.';
        }
      }

      const { books: planned, files } = await this.syncManager.planAmazonSync(
        remoteBooks,
        run,
        options
      );
      // Match against the complete library before narrowing a retry to failed books.
      const books = targets
        ? planned.filter((book) => book.asin && targets.has(book.asin))
        : planned;
      if (targets && (!targets.size || targets.size !== books.length)) {
        throw new Error('The Kindle library changed. Run a full sync to check all books.');
      }
      if (task.cancelled()) return;
      syncCancellation.setTotalCount(books.length);
      ee.emit('fetchingBooksSuccess', books);
      // Keep only entries in this complete notebook. Flush once per run, also
      // when interrupted, so already finished books need not be fetched again.
      const checks: BookChecks = Object.create(null) as BookChecks;
      for (const { asin, amazonSource } of remoteBooks) {
        if (amazonSource === 'library') continue;
        if (Object.prototype.hasOwnProperty.call(previous, asin))
          checks[asin] = previous[asin];
      }
      let failed: number;
      try {
        failed = await this.syncBooks(books, files, checks, run, options);
      } finally {
        if (!syncCancellation.isClosed)
          settingsStore.actions.saveAmazonChecks(previous, checks);
      }
      if (task.cancelled()) return;
      if (get(settingsStore).amazonChecks !== checks)
        throw new Error('Amazon sync settings changed. Run a full sync again.');
      run.finish(failed > 0, warning);
    } catch (error) {
      if (!task.cancelled()) run.stop(String(error));
    } finally {
      run.cancelled = task.cancelled();
      task.finish();
    }
  }

  public async resync(file: KindleFile): Promise<void> {
    if (syncCancellation.isActive || syncCancellation.isClosed) {
      console.warn('Kindle: Sync already in progress, ignoring resync request');
      return;
    }

    const options = captureImportSettings();
    const { region } = options;
    const task = syncCancellation.start('amazon');
    try {
      ee.emit('resyncBook', file);
      if (!(await this.login(region)) || task.cancelled()) return;
      // The note already identifies the book. Don't download the entire list.
      const highlights = await scrapeHighlightsForBook(
        file.book,
        task.cancelled,
        undefined,
        region
      );
      if (task.cancelled()) return;
      const diffs = await this.syncManager.resyncBook(
        file,
        file.book,
        highlights,
        false,
        options
      );
      if (!task.cancelled()) ee.emit('resyncComplete', file, diffs.length);
    } catch (error) {
      if (!task.cancelled())
        ee.emit('resyncFailure', file, String(stoppedAt(file.book, error)));
    } finally {
      task.finish();
    }
  }

  private async login(region: AmazonAccount): Promise<boolean> {
    ee.emit('startLogin');

    const modal = new AmazonLoginModal(region);
    const success = await modal.doLogin();

    if (!syncCancellation.isCancelled) ee.emit('loginComplete', success);

    return success;
  }

  private async syncBooks(
    books: Book[],
    files: BookIndex<KindleFile>,
    checks: BookChecks,
    run: SyncRun,
    options: ImportSettings
  ): Promise<number> {
    const { region } = options;
    let failed = 0;
    for (const [index, book] of books.entries()) {
      if (syncCancellation.isCancelled) {
        break;
      }

      if (!book.asin) throw new Error('Missing Amazon book identifier.');
      const outcome = run.record(book);
      let highlights: Highlight[] = [];
      try {
        // Never let an earlier successful check hide a failed or interrupted retry.
        const libraryOnly = book.amazonSource === 'library';
        if (!libraryOnly) checks[book.asin] = null;
        ee.emit('syncBook', book, index);
        const checked = new Date().toISOString().slice(0, 10);
        let skipped = false;

        if (!libraryOnly)
          highlights = await scrapeHighlightsForBook(
            book,
            () => syncCancellation.isCancelled,
            (count) => {
              outcome.unavailable = count;
              skipped = true;
            },
            region
          );
        if (syncCancellation.isCancelled) break;
        outcome.found = highlights.length;
        const added = await this.syncManager.syncBook(
          book,
          highlights,
          files,
          outcome,
          options
        );
        if (syncCancellation.isCancelled) break;

        const annotated = annotationDay(book.lastAnnotatedDate);
        if (annotated && !skipped) {
          // No-op checks deliberately leave old note properties alone.
          const local =
            added || outcome.repaired || outcome.destination?.via === 'created'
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
        run.saved(book, highlights, added);

        if (!libraryOnly && index < books.length - 1) {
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
          run.review({
            book,
            highlights,
            reason: error.reason,
            candidates: error.candidates,
            folder: run.folder,
          });
          continue;
        }
        run.rejected(
          book,
          error instanceof BookExportLimitError ? error.reason : String(error)
        );
      }
    }
    return failed;
  }
}
