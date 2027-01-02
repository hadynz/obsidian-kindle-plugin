import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import { damagedProperties } from '~/fileManager/recovery';
import { ignoredTitle } from '~/ignoredBooks';
import { Catalogue } from '~/metadata/catalogue';
import type { Book, BookMetadata, Highlight, KindleFile } from '~/models';
import { getRenderers, resolveTemplates } from '~/rendering';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';
import { startLocation, withBlockIds } from '~/utils/highlightIdentity';

import type { DiffResult } from '../diffManager';
import { DiffManager } from '../diffManager';
import { captureImportSettings, ImportSettings } from '../importSettings';
import { BookOutcome, destination, SyncRun } from '../outcomes';

import { BookIndex } from './bookIndex';
import { diffBooks } from './diffBooks';
import { BookMatchError, PendingMatch, useSavedMatches } from './matches';
import { templateProviders } from './metadataTemplates';
import { applyChoices, Choice, compare, Comparison, Outcome } from './review';

export default class SyncManager {
  readonly catalogue = new Catalogue();
  constructor(
    private fileManager: FileManager,
    private onBookCreated?: (folder: string) => Promise<void>
  ) {}

  public async indexVault(
    remoteBooks: Book[],
    options = captureImportSettings()
  ): Promise<BookIndex<KindleFile>> {
    const notes = remoteBooks.length
      ? await this.fileManager.scanForSync(options.highlightsFolder)
      : [];
    const index = new BookIndex(notes, (file) => file.book, remoteBooks);
    const { bookMatches, highlightsFolder } = options;
    useSavedMatches(
      index,
      notes,
      (bookMatches ?? []).filter((rule) => rule.folder === highlightsFolder)
    );
    return index;
  }

  public async planAmazonSync(
    remoteBooks: Book[],
    run?: SyncRun,
    options = captureImportSettings()
  ): Promise<{ books: Book[]; files: BookIndex<KindleFile> }> {
    const { lastSyncBySource, amazonChecks } = get(settingsStore);
    // All editions participate in matching, even when a title is ignored.
    const files = await this.indexVault(remoteBooks, options);
    const ignored = ignoredTitle(options.ignoredBooks);
    const included = remoteBooks.filter((book) => {
      if (!ignored(book.title)) return true;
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
        if (result.kind === 'matched' && result.item.damaged) return null;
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
        row.reason =
          row.book.amazonSource === 'library'
            ? 'This book already has a note and does not appear in Kindle Notebook.'
            : row.book.asin && amazonChecks?.[row.book.asin]?.empty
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
    outcome?: BookOutcome,
    options = captureImportSettings()
  ): Promise<number> {
    const result = files.match(book);
    if (result.kind === 'matched' && result.item.damaged) {
      const { item } = result;
      if (
        !highlights.length ||
        !book.asin ||
        book.asin !== item.book.asin ||
        outcome?.unavailable
      )
        throw damagedProperties(item.file);
      const diffs = await this.resyncBook({ ...item, book }, book, highlights, false, options);
      if (outcome) outcome.repaired = true;
      return diffs.length;
    }
    if (
      !highlights.length &&
      ((book.amazonSource !== 'library' && book.amazonSource !== 'both') ||
        result.kind === 'matched' ||
        outcome?.unavailable)
    )
      return 0;
    if (outcome) outcome.destination = destination(book, result);
    if (result.kind === 'review') {
      throw new BookMatchError(result.reason, result.candidates);
    }
    if (result.kind === 'new') {
      const candidates = files.sameAuthorAcrossSources(book);
      if (candidates.length) await this.checkOverlap(highlights, candidates);
      if (syncCancellation.isCancelled) return 0;
      const created = await this.createBook(book, highlights, options);
      if (outcome && created) outcome.destination = { path: created.path, via: 'created' };
      return highlights.length;
    }
    const file = result.item;
    if (result.remembered) {
      const additions = await this.resyncBook(
        { ...file, book: book.asin ? book : file.book },
        file.book,
        highlights,
        !book.asin,
        options
      );
      return additions.length;
    }
    // Keep the Amazon identity and Kindle links when adding device highlights.
    const identity = !book.asin && file.book.asin ? file.book : book;
    const diffs = await this.resyncBook(
      { ...file, book: identity },
      identity,
      highlights,
      !book.asin,
      options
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
    byLocation = false,
    options = captureImportSettings()
  ): Promise<DiffResult[]> {
    const diffManager = await DiffManager.create(this.fileManager, file);

    const diffs = diffManager.diff(remoteHighlights, byLocation);

    if ((diffs.length > 0 || file.damaged) && !syncCancellation.isCancelled) {
      await diffManager.applyDiffs(remoteBook, remoteHighlights, diffs, options);
    }

    return diffs;
  }

  public compareMatch(match: PendingMatch, candidate: KindleFile): Promise<Comparison> {
    return compare(this.fileManager, match, candidate);
  }

  public applyMatches(choices: Choice[]): Promise<Outcome[]> {
    const options = captureImportSettings();
    return applyChoices(this.fileManager, choices, async (match) => {
      const file = await this.createBook(match.book, match.highlights, options, match.folder);
      if (!file) throw new Error('Sync cancelled.');
      return file.path;
    });
  }

  private async createBook(
    book: Book,
    highlights: Highlight[],
    settings: ImportSettings,
    separateFolder?: string
  ) {
    const metadata = await this.syncMetadata(book, settings);
    if (syncCancellation.isCancelled) return;

    const identified = withBlockIds(highlights);
    const content = settings.individualHighlights
      ? identified
      : getRenderers(settings).fileRenderer.render({
          book,
          highlights: identified,
          metadata,
        });

    const separate = separateFolder !== undefined;
    if (separate && get(settingsStore).highlightsFolder !== separateFolder)
      throw new Error('The highlights folder changed. Sync again.');
    const file = await this.fileManager.createFile(
      book,
      metadata,
      content,
      highlights.length,
      settings.includeBlockIds && !settings.individualHighlights
        ? undefined
        : identified.map((h) => h.id),
      separate,
      settings
    );
    if (file && this.onBookCreated) await this.onBookCreated(settings.highlightsFolder);
    return file;
  }

  private async syncMetadata(
    book: Book,
    settings: ImportSettings
  ): Promise<BookMetadata | undefined> {
    if (!settings.metadata.apple && !settings.metadata.amazon) return;
    const templates = resolveTemplates(settings);
    const required = templateProviders(templates.fileTemplate, templates.fileNameTemplate);
    const apple = settings.metadata.apple && required.apple;
    const amazon = !!book.asin && settings.metadata.amazon && required.amazon;
    if (!apple && !amazon) return;
    const cancelled = syncCancellation.capture();
    const valid = () => {
      const current = get(settingsStore);
      return (
        !cancelled() &&
        (!apple || current.metadata.apple) &&
        (!amazon || current.metadata.amazon) &&
        settings.amazonRegion === current.amazonRegion
      );
    };
    const result = await this.catalogue.lookup(
      book,
      settings.amazonRegion,
      { apple, amazon },
      valid,
      true
    );
    return valid() ? result.value : undefined;
  }
}
