import { MetadataCache, normalizePath, TAbstractFile, TFile, TFolder, Vault } from 'obsidian';
import { get } from 'svelte/store';

import type { Book, BookMetadata, KindleFile } from '~/models';
import { settingsStore } from '~/store';
import { captureImportSettings } from '~/sync/importSettings';
import { syncCancellation } from '~/sync/syncCancellation';
import { mergeFrontmatter } from '~/utils';
import { legacyKey } from '~/utils/bookIdentity';

import { bookFilePath, bookToFrontMatter, frontMatterToBook } from './mappers';
import { migrateProperties, parseNote, toKindleFile } from './properties';
import { TrackingStore } from './tracking';

const PropertyPrefix = 'kindle-';

export default class FileManager {
  private originals = new WeakMap<KindleFile, string>();

  readonly tracking: TrackingStore;

  constructor(
    private vault: Vault,
    private metadataCache: MetadataCache,
    pluginDirectory?: string
  ) {
    this.tracking = new TrackingStore(vault.adapter, pluginDirectory);
  }

  private async readNote(file: TFile): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.vault.read(file);
      } catch {
        if (attempt === 3 || syncCancellation.isCancelled) {
          throw new Error(`Could not read ${file.path}. Check that it is available locally.`);
        }
        await new Promise((resolve) => window.setTimeout(resolve, 100 * attempt));
      }
    }
  }

  public async readFile(file: KindleFile): Promise<string> {
    const text = await this.readNote(file.file);
    const note = parseNote(file.file, text);
    const current = note?.book;
    const expected = frontMatterToBook(file.frontmatter);
    if (
      !current ||
      current.asin !== expected.asin ||
      legacyKey(current) !== legacyKey(expected) ||
      current.author !== expected.author
    ) {
      throw new Error(`Kindle identity changed in ${file.file.path}. Sync again.`);
    }
    // Use the revision on disk, even when Obsidian's cache still holds the previous one.
    file.frontmatter = note.frontmatter;
    this.originals.set(file, text);
    return text;
  }

  public markdownFiles(destination = get(settingsStore).highlightsFolder): TFile[] {
    const folder = normalizePath(destination);
    const root = folder === '/' || folder === '';
    const start = root ? this.vault.getRoot() : this.vault.getAbstractFileByPath(folder);
    if (!start) return [];
    if (!(start instanceof TFolder))
      throw new Error('The highlights destination is not a folder.');

    // Only inspect the selected subtree. For vault-root imports, the plugin
    // has always excluded subfolders to avoid matching unrelated notes.
    const files: TFile[] = [];
    const pending = [start];
    let next: TFolder | undefined;
    while ((next = pending.pop())) {
      for (const entry of next.children) {
        if (entry instanceof TFile && entry.extension.toLowerCase() === 'md')
          files.push(entry);
        else if (!root && entry instanceof TFolder) pending.push(entry);
      }
    }
    return files;
  }

  private async inspectNote(file: TFile): Promise<KindleFile | undefined> {
    try {
      const cache = this.metadataCache.getFileCache(file);
      if (cache) return toKindleFile(file, cache.frontmatter);
    } catch {
      // Verify incomplete or inconsistent metadata against the note itself.
    }
    return parseNote(file, await this.readNote(file));
  }

  // Bound simultaneous cloud reads. An unreadable file must never be
  // mistaken for an absent note when planning new files.
  public async scanForSync(destination?: string): Promise<KindleFile[]> {
    const notes: KindleFile[] = [];
    const files = this.markdownFiles(destination);
    const batchSize = 8;
    for (let i = 0; i < files.length; i += batchSize) {
      if (syncCancellation.isCancelled) break;
      const batch = await Promise.all(
        files.slice(i, i + batchSize).map((file) => this.inspectNote(file))
      );
      for (const note of batch) if (note) notes.push(note);
    }
    return notes;
  }

  public mapToKindleFile(file: TAbstractFile): KindleFile | undefined {
    if (!(file instanceof TFile)) return;
    try {
      return toKindleFile(file, this.metadataCache.getFileCache(file)?.frontmatter);
    } catch {
      return;
    }
  }

  public getKindleFiles(): KindleFile[] {
    try {
      return this.markdownFiles()
        .map((file) => this.mapToKindleFile(file))
        .filter((file): file is KindleFile => file !== undefined);
    } catch {
      return []; // Settings or vault not ready during startup.
    }
  }

  public async createFile(
    book: Book,
    metadata: BookMetadata | undefined,
    content: string,
    highlightsCount: number,
    ids?: string[],
    separate = false,
    settings = captureImportSettings()
  ): Promise<TFile | undefined> {
    const original = normalizePath(bookFilePath(book, metadata, settings));
    let path = original;
    // Only an explicit Keep separate may choose an unused alternative.
    if (separate) {
      const stem = original.replace(/\.md$/i, '');
      for (let n = 2; this.vault.getAbstractFileByPath(path); n++) path = `${stem} (${n}).md`;
    }
    if (this.vault.getAbstractFileByPath(path)) {
      throw new Error(`A file already exists at ${path}. No note was changed.`);
    }
    const cancelled = syncCancellation.capture();
    if (cancelled()) return;
    const tracking = ids && (await this.tracking.stage(book, ids));
    if (cancelled()) return;
    return this.vault.create(
      path,
      this.generateBookContent(book, content, highlightsCount, tracking)
    );
  }

  public unchanged(file: KindleFile, text: string): boolean {
    return this.originals.get(file) === text;
  }

  public async updateFile(
    kindleFile: KindleFile,
    remoteBook: Book,
    content: string,
    highlightsCount: number,
    ids?: string[]
  ): Promise<void> {
    const { file } = kindleFile;
    const cancelled = syncCancellation.capture();
    if (cancelled()) return;
    const tracking = ids && (await this.tracking.stage(remoteBook, ids));
    if (cancelled()) return;
    const next = this.generateBookContent(remoteBook, content, highlightsCount, tracking);
    const update = (current: string): string => {
      if (cancelled()) throw new Error('Sync cancelled.');
      if (this.originals.get(kindleFile) !== current) {
        throw new Error(`${file.path} changed during sync. Sync again.`);
      }
      return next;
    };

    if (this.vault.process) {
      await this.vault.process(file, update);
    } else {
      // Older Obsidian versions predate Vault.process.
      await this.vault.modify(file, update(await this.readNote(file)));
    }
    this.originals.delete(kindleFile);
  }

  /**
   * Generate book content by combining both book (a) book markdown and
   * (b) rendered book highlights
   * Uses flat properties format compatible with Obsidian's properties system
   */
  private generateBookContent(
    book: Book,
    content: string,
    highlightsCount: number,
    tracking?: string
  ): string {
    const frontmatter = bookToFrontMatter(book, highlightsCount);

    // Use flat properties format for better Obsidian compatibility
    const flatProperties: Record<string, unknown> = {
      [`${PropertyPrefix}bookId`]: frontmatter.bookId,
      [`${PropertyPrefix}title`]: frontmatter.title,
      [`${PropertyPrefix}author`]: frontmatter.author,
      [`${PropertyPrefix}highlightsCount`]: frontmatter.highlightsCount,
    };

    if (tracking) flatProperties['kindle-tracking'] = tracking;

    // Only add optional fields if they exist
    if (frontmatter.asin) {
      flatProperties[`${PropertyPrefix}asin`] = frontmatter.asin;
    }
    if (frontmatter.lastAnnotatedDate) {
      flatProperties[`${PropertyPrefix}lastAnnotatedDate`] = frontmatter.lastAnnotatedDate;
    }
    if (frontmatter.bookImageUrl) {
      flatProperties[`${PropertyPrefix}bookImageUrl`] = frontmatter.bookImageUrl;
    }

    return mergeFrontmatter(content, flatProperties);
  }

  /**
   * Migrate existing files from nested kindle-sync format to flat properties format
   * This converts old files that have kindle-sync: {...} to individual kindle-* properties
   */
  public async migrateToFlatProperties(): Promise<{
    migrated: number;
    failed: number;
    errors: string[];
  }> {
    if (syncCancellation.isActive) throw new Error('Wait for the current sync to finish.');
    let migrated = 0;
    const errors: string[] = [];
    for (const file of this.markdownFiles()) {
      const path = file.path;
      try {
        const cache = this.metadataCache.getFileCache(file);
        if (cache && !cache.frontmatter?.['kindle-sync']) continue;
        const original = await this.readNote(file);
        const next = migrateProperties(file, original);
        if (next === undefined) continue;

        await this.vault.process(file, (current) => {
          if (file.path !== path || original !== current || syncCancellation.isActive)
            throw new Error('Note changed or sync started during migration. Try again.');
          return next;
        });
        migrated++;
      } catch (error) {
        errors.push(`Failed to migrate ${path}: ${String(error)}`);
      }
    }

    return { migrated, failed: errors.length, errors };
  }
}
