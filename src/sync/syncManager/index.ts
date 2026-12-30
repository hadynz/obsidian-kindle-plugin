import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, BookMetadata, Highlight, KindleFile } from '~/models';
import { getRenderers } from '~/rendering';
import { scrapeBookMetadata } from '~/scraper';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

import type { DiffResult } from '../diffManager';
import { DiffManager } from '../diffManager';

import { BookIndex } from './bookIndex';
import { diffBooks } from './diffBooks';

export default class SyncManager {
  constructor(private fileManager: FileManager) {
    this.fileManager = fileManager;
  }

  public async indexVault(remoteBooks: Book[]): Promise<BookIndex<KindleFile>> {
    const notes = remoteBooks.length ? await this.fileManager.scanForSync() : [];
    return new BookIndex(notes, (file) => file.book, remoteBooks);
  }

  public async planAmazonSync(
    remoteBooks: Book[]
  ): Promise<{ books: Book[]; files: BookIndex<KindleFile> }> {
    const lastSyncDate = get(settingsStore).lastSyncDate;
    const ignoredBooks = get(settingsStore).ignoredBooks ?? [];
    const files = await this.indexVault(remoteBooks);
    const booksToSync = diffBooks(remoteBooks, (book) => files.find(book)?.book, lastSyncDate);

    if (ignoredBooks.length === 0) {
      return { books: booksToSync, files };
    }

    const ignoredLower = ignoredBooks
      .map((t) => t.toLowerCase().trim())
      .filter((t) => t !== '');
    const books = booksToSync.filter((book) => {
      const titleLower = book.title.toLowerCase().trim();
      return !ignoredLower.some((pattern) => titleLower.includes(pattern));
    });
    return { books, files };
  }

  public async syncBook(
    book: Book,
    highlights: Highlight[],
    files: BookIndex<KindleFile>
  ): Promise<void> {
    if (highlights.length === 0) {
      return; // No highlights for book. Skip sync
    }

    const file = files.find(book);
    if (file === null) {
      throw new Error(
        `Ambiguous Kindle notes or editions for "${book.title}". No note was changed.`
      );
    }

    if (file == null) {
      await this.createBook(book, highlights);
    } else {
      await this.resyncBook({ ...file, book }, book, highlights);
    }
  }

  public async resyncBook(
    file: KindleFile,
    remoteBook: Book,
    remoteHighlights: Highlight[]
  ): Promise<DiffResult[]> {
    const diffManager = await DiffManager.create(this.fileManager, file);

    const diffs = diffManager.diff(remoteHighlights);

    if (diffs.length > 0 && !syncCancellation.isCancelled) {
      await diffManager.applyDiffs(remoteBook, remoteHighlights, diffs);
    }

    return diffs;
  }

  private async createBook(book: Book, highlights: Highlight[]): Promise<void> {
    const metadata = await this.syncMetadata(book);
    if (syncCancellation.isCancelled) return;

    const content = getRenderers().fileRenderer.render({ book, highlights, metadata });

    await this.fileManager.createFile(book, metadata, content, highlights.length);
  }

  private async syncMetadata(book: Book): Promise<BookMetadata> {
    let metadata: BookMetadata;

    try {
      if (get(settingsStore).downloadBookMetadata && book.asin) {
        metadata = await scrapeBookMetadata(book);
      }
    } catch (error) {
      console.error(`Couldn't download metadata for ${book.title}`, error);
    }

    return metadata;
  }
}
