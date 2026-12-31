import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, BookMetadata, Highlight, KindleFile } from '~/models';
import { getRenderers, resolveTemplates } from '~/rendering';
import { scrapeBookMetadata } from '~/scraper';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

import type { DiffResult } from '../diffManager';
import { DiffManager } from '../diffManager';
import { withBlockIds } from '../diffManager/helpers';

import { BookIndex } from './bookIndex';
import { diffBooks } from './diffBooks';
import { templatesRequireBookMetadata } from './metadataTemplates';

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
    const { lastSyncDate, ignoredBooks, amazonChecks } = get(settingsStore);
    // All editions participate in matching, even when a title is ignored.
    const files = await this.indexVault(remoteBooks);
    const ignored = (ignoredBooks ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const included = remoteBooks.filter(
      (book) => !ignored.some((pattern) => book.title.toLowerCase().includes(pattern))
    );
    const books = diffBooks(
      included,
      (book) => {
        const file = files.find(book);
        return file === null ? null : file?.book;
      },
      lastSyncDate,
      amazonChecks
    );
    return { books, files };
  }

  public async syncBook(
    book: Book,
    highlights: Highlight[],
    files: BookIndex<KindleFile>
  ): Promise<number> {
    const file = files.find(book);
    if (file === null) {
      throw new Error(
        `Ambiguous Kindle notes or editions for "${book.title}". No note was changed.`
      );
    }

    if (highlights.length === 0) return 0;
    if (file == null) {
      await this.createBook(book, highlights);
      return highlights.length;
    }
    // Keep the Amazon identity and Kindle links when adding device highlights.
    const identity = !book.asin && file.book.asin ? file.book : book;
    const diffs = await this.resyncBook(
      { ...file, book: identity },
      identity,
      highlights,
      !book.asin
    );
    return diffs.length;
  }

  public async resyncBook(
    file: KindleFile,
    remoteBook: Book,
    remoteHighlights: Highlight[],
    byLocation = false
  ): Promise<DiffResult[]> {
    const diffManager = await DiffManager.create(this.fileManager, file);

    const diffs = diffManager.diff(remoteHighlights, byLocation);

    if (diffs.length > 0 && !syncCancellation.isCancelled) {
      await diffManager.applyDiffs(remoteBook, remoteHighlights, diffs);
    }

    return diffs;
  }

  private async createBook(book: Book, highlights: Highlight[]): Promise<void> {
    const metadata = await this.syncMetadata(book);
    if (syncCancellation.isCancelled) return;

    const settings = get(settingsStore);
    const identified = withBlockIds(highlights);
    const content = getRenderers(settings).fileRenderer.render({
      book,
      highlights: identified,
      metadata,
    });

    await this.fileManager.createFile(
      book,
      metadata,
      content,
      highlights.length,
      settings.includeBlockIds ? undefined : identified.map((h) => h.id)
    );
  }

  private async syncMetadata(book: Book): Promise<BookMetadata> {
    let metadata: BookMetadata;

    try {
      const settings = get(settingsStore);
      if (!settings.downloadBookMetadata || !book.asin) return;
      const { fileTemplate, fileNameTemplate } = resolveTemplates(settings);
      if (templatesRequireBookMetadata(fileTemplate, fileNameTemplate)) {
        metadata = await scrapeBookMetadata(book);
      }
    } catch (error) {
      console.error(`Couldn't download metadata for ${book.title}`, error);
    }

    return metadata;
  }
}
