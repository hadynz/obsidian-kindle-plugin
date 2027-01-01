import { createHash } from 'crypto';
import type { App, TAbstractFile } from 'obsidian';

import { syncCancellation } from '~/sync/syncCancellation';

import { convert } from './conversion';
import type FileManager from './index';

export type Review = {
  path: string;
  reason?: string;
  digest?: string;
  backup?: string;
  count?: number;
  example?: string;
  marker?: string;
};

type Backup = { path: string; original: string; migrated: string };

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const reason = (error: unknown) =>
  error instanceof Error ? error.message : 'Could not read this note.';
const changed = 'Note changed or moved. Review it again.';

// Prefer an occasional false positive to breaking a link. Include aliases,
// embeds, same-note references, Canvas subpaths and URL-encoded anchors.
function collectLinks(text: string, links: Set<string>) {
  for (const match of text.matchAll(/(?:#|%23)\\?(?:\^|%5e)(ref-[\da-z-]+)/gi)) {
    links.add(match[1].toLowerCase());
  }
}

export class Migration {
  readonly directory: string;

  constructor(private app: App, private files: FileManager, pluginDirectory: string) {
    this.directory = pluginDirectory && pluginDirectory + '/migration-backups';
  }

  private async links(cancelled: () => boolean, preview = false): Promise<Set<string>> {
    const links = new Set<string>();
    const { vault } = this.app;
    const sources = vault.getFiles().filter((f) => /^(md|canvas|base)$/i.test(f.extension));
    for (let i = 0; i < sources.length; i += 8) {
      if (cancelled()) break;
      await Promise.all(
        sources.slice(i, i + 8).map(async (f) => {
          try {
            collectLinks(preview ? await vault.cachedRead(f) : await vault.read(f), links);
          } catch {
            throw new Error(
              'Could not check links in ' +
                f.path +
                '. Make the file available locally and try again.'
            );
          }
        })
      );
    }
    return links;
  }

  async review(cancelled: () => boolean): Promise<Review[]> {
    const rows: Review[] = [];
    const candidates = this.files.markdownFiles();
    const pending = new Map<Review, string[]>();
    for (const file of candidates) {
      if (cancelled()) break;
      const { path } = file;
      try {
        const input = await this.app.vault.cachedRead(file);
        const result = convert(file, input, this.app.metadataCache.getFileCache(file));
        if (!result) continue;
        const { blocks, example } = result;
        const row = {
          path,
          digest: digest(input),
          count: blocks.length,
          example,
          marker: blocks[0],
        };
        pending.set(row, blocks);
        rows.push(row);
      } catch (e) {
        rows.push({ path, reason: reason(e) });
      }
    }
    if (pending.size && !cancelled()) {
      const links = await this.links(cancelled, true);
      for (const [row, blocks] of pending) {
        if (blocks.some((id) => links.has(id)))
          row.reason = 'A vault link uses one of these block IDs.';
      }
    }
    return rows;
  }

  // A complete, immutable backup per note also works after a partial run or restart.
  private async save(backup: Backup) {
    const { adapter } = this.app.vault;
    const data = JSON.stringify(backup);
    const path = this.directory + '/' + digest(data) + '.json';
    if (!this.directory) throw new Error('The plugin folder is unavailable.');
    if (!(await adapter.exists(this.directory))) await adapter.mkdir(this.directory);
    if (!(await adapter.exists(path))) await adapter.write(path, data);
    if ((await adapter.read(path)) !== data) throw new Error('Could not verify the backup.');
  }

  private async load(path: string): Promise<Backup> {
    const data = await this.app.vault.adapter.read(path);
    const backup = JSON.parse(data) as Backup;
    if (
      path !== this.directory + '/' + digest(data) + '.json' ||
      typeof backup?.original !== 'string' ||
      typeof backup.path !== 'string' ||
      !backup.path.toLowerCase().endsWith('.md') ||
      typeof backup.migrated !== 'string'
    ) {
      throw new Error('Could not verify the backup.');
    }
    return backup;
  }

  async backups(cancelled: () => boolean): Promise<Review[]> {
    const { vault } = this.app;
    if (!this.directory || !(await vault.adapter.exists(this.directory))) return [];
    const rows: Review[] = [];
    for (const backup of (await vault.adapter.list(this.directory)).files) {
      if (cancelled()) break;
      if (!backup.endsWith('.json')) continue;
      try {
        const { path, original, migrated } = await this.load(backup);
        const file = vault.getFileByPath(path);
        const current = file && (await vault.read(file));
        if (current === original) continue;
        rows.push({
          path,
          backup,
          digest: migrated,
          reason:
            current != null && digest(current) === migrated
              ? undefined
              : 'Edited, synced or moved since conversion. The original is in the backup folder.',
        });
      } catch {
        rows.push({ path: backup, reason: 'Could not read this backup or its note.' });
      }
    }
    return rows;
  }

  async apply(
    selection: Review[],
    cancelled: () => boolean,
    progress: (n: number) => void
  ): Promise<Review[]> {
    const { vault, metadataCache } = this.app;
    const results: Review[] = [];
    // Recheck references after the user reviews the list. Changes elsewhere
    // during the scan or writes invalidate the result for the remaining notes.
    let stale = false;
    const written = new Set<TAbstractFile>();
    const invalidate = (file: TAbstractFile) => {
      if (!written.delete(file) && /\.(md|canvas|base)$/i.test(file.path)) stale = true;
    };
    const events = [
      vault.on('modify', invalidate),
      vault.on('create', invalidate),
      vault.on('rename', invalidate),
    ];
    try {
      const links = selection.some((row) => !row.backup)
        ? await this.links(cancelled)
        : undefined;
      for (const row of selection) {
        if (cancelled()) break;
        const { path, backup } = row;
        try {
          if (syncCancellation.isActive)
            throw new Error('Sync in progress. Try again when it finishes.');
          if (!backup && stale)
            throw new Error('Vault changed during link checks. Review again.');
          const file = vault.getFileByPath(path);
          if (!file || file.path !== path || row.reason) throw new Error(changed);
          const input = await vault.read(file);
          if (digest(input) !== row.digest) throw new Error(changed);
          let output: string;
          if (backup) {
            const record = await this.load(backup);
            if (record.path !== path || record.migrated !== row.digest)
              throw new Error(changed);
            output = record.original;
          } else {
            const result = convert(file, input, metadataCache.getFileCache(file));
            if (!result || !links) throw new Error(changed);
            if (result.blocks.some((id) => links.has(id)))
              throw new Error('A vault link uses one of these block IDs.');
            output = result.text;
            await this.save({ path, original: input, migrated: digest(output) });
            await this.files.tracking.stage(result.book, result.ids);
          }
          await vault.process(file, (current) => {
            if (
              cancelled() ||
              syncCancellation.isActive ||
              file.path !== path ||
              current !== input
            )
              throw new Error(changed);
            if (!backup && stale)
              throw new Error('Vault changed during link checks. Review again.');
            written.add(file);
            return output;
          });
          results.push({ path });
        } catch (e) {
          results.push({ path, reason: reason(e) });
        }
        progress(results.length);
      }
    } finally {
      for (const event of events) vault.offref(event);
    }
    return results;
  }
}
