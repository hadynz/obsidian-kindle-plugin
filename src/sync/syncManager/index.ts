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
import { BookOutcome, destination, SyncRun } from '../outcomes';

import { BookIndex } from './bookIndex';
import { diffBooks } from './diffBooks';
import { BookMatchError, PendingMatch, useSavedMatches } from './matches';
import { templatesRequireBookMetadata } from './metadataTemplates';
import { applyChoices, Choice, compare, Comparison, Outcome } from './review';

export default class SyncManager {
  constructor(private fileManager: FileManager) {
    this.fileManager = fileManager;
  }

  public async indexVault(remoteBooks: Book[]): Promise<BookIndex<KindleFile>> {
    const notes = remoteBooks.length ? await this.fileManager.scanForSync() : [];
    const index = new BookIndex(notes, (file) => file.book, remoteBooks);
    const { bookMatches, highlightsFolder } = get(settingsStore);
    useSavedMatches(
      index,
      notes,
      (bookMatches ?? []).filter((rule) => rule.folder === highlightsFolder)
    );
    return index;
  }

  public async planAmazonSync(
    remoteBooks: Book[],
    run?: SyncRun
  ): Promise<{ books: Book[]; files: BookIndex<KindleFile> }> {
    const { lastSyncBySource, ignoredBooks, amazonChecks } = get(settingsStore);
    // All editions participate in matching, even when a title is ignored.
    const files = await this.indexVault(remoteBooks);
    const ignored = (ignoredBooks ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const included = remoteBooks.filter((book) => {
      if (!ignored.some((pattern) => book.title.toLowerCase().includes(pattern))) return true;
      const row = run?.results.get(book);
      if (row) row.status = 'ignored';
      return false;
    });
    const books = diffBooks(
      included,
      (book) => {
        const result = files.match(book);
        const row = run?.results.get(book);
        if (row) row.destination = destination(book, result);
        return result.kind === 'review'
          ? null
          : result.kind === 'matched'
          ? result.item.book
          : undefined;
      },
      lastSyncBySource?.amazon ? new Date(lastSyncBySource.amazon) : undefined,
      amazonChecks
    );
    if (run) {
      const planned = new Set(books);
      for (const row of run.results.values()) {
        if (row.status === 'ignored' || planned.has(row.book)) continue;
        row.status = 'unchanged';
        row.reason = amazonChecks?.[row.book.asin]?.empty
          ? 'The last check found no highlights. The annotation date has not changed, so the plugin skipped the download.'
          : 'The annotation date has not changed. The plugin skipped the highlight download.';
      }
    }
    return { books, files };
  }

  public async syncBook(
    book: Book,
    highlights: Highlight[],
    files: BookIndex<KindleFile>,
    outcome?: BookOutcome
  ): Promise<number> {
    if (!highlights.length) return 0;
    const result = files.match(book);
    if (outcome) outcome.destination = destination(book, result);
    if (result.kind === 'review') {
      throw new BookMatchError(result.reason, result.candidates);
    }
    if (result.kind === 'new') {
      const candidates = files.sameAuthorAcrossSources(book);
      if (candidates.length) await this.checkOverlap(highlights, candidates);
      if (syncCancellation.isCancelled) return 0;
      const created = await this.createBook(book, highlights);
      if (outcome && created) outcome.destination = { path: created.path, via: 'created' };
      return highlights.length;
    }
    const file = result.item;
    if (result.remembered) {
      const additions = await this.resyncBook(
        { ...file, book: book.asin ? book : file.book },
        file.book,
        highlights,
        !book.asin
      );
      return additions.length;
    }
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

  public compareMatch(match: PendingMatch, candidate: KindleFile): Promise<Comparison> {
    return compare(this.fileManager, match, candidate);
  }

  public applyMatches(choices: Choice[]): Promise<Outcome[]> {
    return applyChoices(this.fileManager, choices, async (match) => {
      const file = await this.createBook(match.book, match.highlights, match.folder);
      return file.path;
    });
  }

  private async createBook(book: Book, highlights: Highlight[], separateFolder?: string) {
    const metadata = await this.syncMetadata(book);
    if (syncCancellation.isCancelled) return;

    const settings = get(settingsStore);
    const identified = withBlockIds(highlights);
    const content = getRenderers(settings).fileRenderer.render({
      book,
      highlights: identified,
      metadata,
    });

    const separate = separateFolder !== undefined;
    if (separate && get(settingsStore).highlightsFolder !== separateFolder)
      throw new Error('The highlights folder changed. Sync again.');
    return this.fileManager.createFile(
      book,
      metadata,
      content,
      highlights.length,
      settings.includeBlockIds ? undefined : identified.map((h) => h.id),
      separate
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
