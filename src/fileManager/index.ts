import matter from 'gray-matter';
import { MetadataCache, normalizePath, TAbstractFile, TFile, TFolder, Vault } from 'obsidian';
import { get } from 'svelte/store';

import type { Book, BookMetadata, KindleFile, KindleFrontmatter } from '~/models';
import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';
import { legacyKey } from '~/sync/syncManager/bookIndex';
import { mergeFrontmatter } from '~/utils';

import { bookFilePath, bookToFrontMatter, frontMatterToBook } from './mappers';
import { TrackingStore } from './tracking';

const SyncingStateKey = 'kindle-sync';
const PropertyPrefix = 'kindle-';

// Older plugin versions left a nested block alongside newer flat properties.
// Prefer the flat values, retaining the legacy ASIN if it is the only one.
function toKindleFile(file: TFile, data: Record<string, unknown>): KindleFile | undefined {
  if (!data) return;
  const nested = data[SyncingStateKey] as KindleFrontmatter | undefined;
  const flat = data['kindle-bookId'] != null || data['kindle-asin'] != null;
  if (!flat && !nested) return;

  const flatAsin = String(data['kindle-asin'] ?? '').trim();
  const nestedAsin = String(nested?.asin ?? '').trim();
  if (flatAsin && nestedAsin && flatAsin !== nestedAsin) {
    throw new Error(`Conflicting Kindle identities in ${file.path}`);
  }
  const bookId = data['kindle-bookId'] ?? nested?.bookId;
  const date = data['kindle-lastAnnotatedDate'] ?? nested?.lastAnnotatedDate;
  const frontmatter: KindleFrontmatter = {
    tracking: 'kindle-tracking' in data ? String(data['kindle-tracking']) : undefined,
    bookId: bookId == null ? undefined : String(bookId),
    asin: flatAsin || nestedAsin || undefined,
    title: String(data['kindle-title'] ?? nested?.title ?? ''),
    author: String(data['kindle-author'] ?? nested?.author ?? ''),
    lastAnnotatedDate:
      date instanceof Date ? date.toISOString().slice(0, 10) : (date as string),
    bookImageUrl: (data['kindle-bookImageUrl'] as string) ?? nested?.bookImageUrl,
    highlightsCount: (data['kindle-highlightsCount'] as number) ?? nested?.highlightsCount,
  };
  if (!frontmatter.asin && (!frontmatter.bookId || !frontmatter.title)) {
    throw new Error(`Incomplete Kindle identity in ${file.path}`);
  }
  return { file, frontmatter, book: frontMatterToBook(frontmatter) };
}

export function parseNote(file: TFile, text: string): KindleFile | undefined {
  // Only parse YAML, never gray-matter's executable language extensions.
  if (!/^\uFEFF?---[ \t]*\r?\n/.test(text) || !text.includes('kindle-')) return;
  try {
    // Passing options disables gray-matter's unbounded cache of full notes.
    return toKindleFile(file, matter(text, {}).data);
  } catch {
    throw new Error(`Could not read Kindle properties in ${file.path}`);
  }
}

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

  public markdownFiles(): TFile[] {
    const folder = normalizePath(get(settingsStore).highlightsFolder);
    const root = folder === '/' || folder === '';
    const start = root ? this.vault.getRoot() : this.vault.getAbstractFileByPath(folder);
    if (!start) return [];
    if (!(start instanceof TFolder))
      throw new Error('The highlights destination is not a folder.');

    // Only inspect the selected subtree. For vault-root imports, the plugin
    // has always excluded subfolders to avoid matching unrelated notes.
    const files: TFile[] = [];
    const pending = [start];
    while (pending.length) {
      for (const entry of pending.pop().children) {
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
  public async scanForSync(): Promise<KindleFile[]> {
    const notes: KindleFile[] = [];
    const files = this.markdownFiles();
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
        .filter(Boolean);
    } catch {
      return []; // Settings or vault not ready during startup.
    }
  }

  public async createFile(
    book: Book,
    metadata: BookMetadata,
    content: string,
    highlightsCount: number,
    ids?: string[],
    separate = false
  ): Promise<TFile> {
    const original = normalizePath(bookFilePath(book, metadata));
    let path = original;
    // Only an explicit Keep separate may choose an unused alternative.
    if (separate) {
      const stem = original.replace(/\.md$/i, '');
      for (let n = 2; this.vault.getAbstractFileByPath(path); n++) path = `${stem} (${n}).md`;
    }
    if (this.vault.getAbstractFileByPath(path)) {
      throw new Error(`A file already exists at ${path}. No note was changed.`);
    }
    const tracking = ids && (await this.tracking.stage(book, ids));
    if (syncCancellation.isCancelled) return;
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
    const tracking = ids && (await this.tracking.stage(remoteBook, ids));
    if (syncCancellation.isCancelled) return;
    const next = this.generateBookContent(remoteBook, content, highlightsCount, tracking);
    const update = (current: string): string => {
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
    const kindleFiles = this.getKindleFiles();
    let migrated = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const kindleFile of kindleFiles) {
      try {
        const fileCache = this.metadataCache.getFileCache(kindleFile.file);

        // Check if file uses old nested format
        if (fileCache?.frontmatter?.[SyncingStateKey]) {
          // File uses old format, migrate it
          const oldFrontmatter = fileCache.frontmatter[SyncingStateKey] as KindleFrontmatter;

          // Read the file content
          const fileContent = await this.vault.read(kindleFile.file);

          // Parse frontmatter
          const { data, content } = matter(fileContent);

          // Remove the old nested property
          const newData = { ...data };
          delete newData[SyncingStateKey];

          // Add flat properties
          const flatProperties: Record<string, unknown> = {
            [`${PropertyPrefix}bookId`]: oldFrontmatter.bookId,
            [`${PropertyPrefix}title`]: oldFrontmatter.title,
            [`${PropertyPrefix}author`]: oldFrontmatter.author,
            [`${PropertyPrefix}highlightsCount`]: oldFrontmatter.highlightsCount,
          };

          // Add optional fields
          if (oldFrontmatter.asin) {
            flatProperties[`${PropertyPrefix}asin`] = oldFrontmatter.asin;
          }
          if (oldFrontmatter.lastAnnotatedDate) {
            flatProperties[`${PropertyPrefix}lastAnnotatedDate`] =
              oldFrontmatter.lastAnnotatedDate;
          }
          if (oldFrontmatter.bookImageUrl) {
            flatProperties[`${PropertyPrefix}bookImageUrl`] = oldFrontmatter.bookImageUrl;
          }

          // Merge with existing properties (preserving other properties)
          const mergedData = { ...newData, ...flatProperties };

          // Reconstruct file with new frontmatter
          const updatedContent = matter.stringify(content, mergedData);

          // Write back to file
          await this.vault.modify(kindleFile.file, updatedContent);

          // Give Obsidian time to process
          await new Promise((resolve) => window.setTimeout(resolve, 50));

          migrated++;
        } else if (fileCache?.frontmatter?.[`${PropertyPrefix}bookId`]) {
          // File already uses new format, skip
          continue;
        }
      } catch (error) {
        failed++;
        const errorMsg = `Failed to migrate ${kindleFile.file.path}: ${String(error)}`;
        errors.push(errorMsg);
        console.error(errorMsg);
      }
    }

    return { migrated, failed, errors };
  }
}
