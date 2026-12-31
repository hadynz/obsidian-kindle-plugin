import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, BookMetadata, Highlight, KindleFile } from '~/models';
import { getRenderers, resolveTemplates } from '~/rendering';
import { scrapeBookMetadata } from '~/scraper';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

import type { DiffResult } from '../diffManager';
import { DiffManager } from '../diffManager';
import { startLocation, withBlockIds } from '../diffManager/helpers';

import { BookIndex } from './bookIndex';
import { diffBooks } from './diffBooks';
import { templatesRequireBookMetadata } from './metadataTemplates';

export class BookMatchError extends Error {
  constructor(
    readonly reason: 'ambiguous' | 'title' | 'overlap',
    readonly candidates: KindleFile[]
  ) {
    const label =
      reason === 'ambiguous' ? 'Ambiguous Kindle notes or editions' : 'Possible duplicate';
    const paths = candidates.map((candidate) => candidate.file.path).join(', ');
    super(`${label} — ${paths}. No note was changed.`);
  }
}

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
    if (!highlights.length) return 0;
    const result = files.match(book);
    if (result.kind === 'review') {
      throw new BookMatchError(result.reason, result.candidates);
    }
    if (result.kind === 'new') {
      const candidates = files.sameAuthorAcrossSources(book);
      if (candidates.length) await this.checkOverlap(highlights, candidates);
      if (syncCancellation.isCancelled) return 0;
      await this.createBook(book, highlights);
      return highlights.length;
    }
    const file = result.item;
    // Keep the Amazon identity and Kindle links when adding device highlights.
    const identity = !book.asin && file.book.asin ? file.book : book;
    const diffs = await this.resyncBook(
      { ...file, book: identity },
      identity,
      highlights,
      !book.asin
    );
    if (diffs.length && book.asin && !file.book.asin && !syncCancellation.isCancelled) {
      files.promotedToAmazon(file, book.asin);
    }
    return diffs.length;
  }

  // For completely different titles, require two independent locations
  // before holding a new import. This never authorises a write to a candidate.
  private async checkOverlap(
    highlights: Highlight[],
    candidates: KindleFile[]
  ): Promise<void> {
    const located = new Map<string, string>();
    for (const highlight of withBlockIds(highlights)) {
      const location = startLocation(highlight.location);
      if (location && highlight.text) located.set(highlight.id, location);
    }
    if (new Set(located.values()).size < 2) return;

    const matches: KindleFile[] = [];
    for (const candidate of candidates) {
      if (syncCancellation.isCancelled) return;
      // Use a temporary copy so the writer does not retain full note bodies
      // for the lifetime of the vault index.
      const diff = await DiffManager.create(this.fileManager, { ...candidate });
      if (diff.matchingLocations(located) >= 2) matches.push(candidate);
    }
    if (matches.length) throw new BookMatchError('overlap', matches);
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
