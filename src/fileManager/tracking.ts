import { createHash } from 'crypto';
import type { DataAdapter } from 'obsidian';

import type { Book, KindleFrontmatter } from '~/models';

// One reference per note, independent of its filename. Bind each snapshot to
// the edition and the complete ID list, including repeats and standalone notes.
export function revision(book: Book, ids: string[]): string {
  const identity = book.asin || [book.id, book.title, book.author ?? ''];
  const digest = createHash('sha256')
    .update(JSON.stringify([identity, ids]))
    .digest('hex');
  return 'local-' + digest.slice(0, 32);
}

export class TrackingStore {
  private directory: string;

  constructor(private adapter: DataAdapter, pluginDirectory = '') {
    this.directory = pluginDirectory && pluginDirectory + '/tracking';
  }

  async read(book: Book, properties: KindleFrontmatter): Promise<string[]> {
    const { tracking, highlightsCount } = properties;
    try {
      if (!this.directory || !tracking || !/^local-[a-f0-9]{32}$/.test(tracking))
        throw Error();
      const raw = await this.adapter.read(this.directory + '/' + tracking + '.json');
      const ids: unknown = JSON.parse(raw);
      if (
        !Array.isArray(ids) ||
        // A book imported before its first highlight has a valid empty snapshot.
        ids.length !== highlightsCount ||
        !ids.every((id: unknown): id is string => typeof id === 'string' && id.length > 0) ||
        new Set(ids).size !== ids.length ||
        revision(book, ids) !== tracking
      )
        throw Error();
      return ids;
    } catch {
      throw new Error(
        'Import history is missing or out of date. Restore the plugin’s tracking folder from a backup or the last device to sync this book, then retry. The note was left unchanged.'
      );
    }
  }

  // Stage an immutable snapshot first. The note write commits it by changing
  // the pointer alongside the body. A failed or interrupted write can never
  // advance the previous note's history or erase the last good snapshot.
  async stage(book: Book, ids: string[]): Promise<string> {
    const key = revision(book, ids);
    const path = this.directory + '/' + key + '.json';
    const data = JSON.stringify(ids);
    try {
      if (!this.directory || new Set(ids).size !== ids.length) throw Error();
      if (!(await this.adapter.exists(this.directory)))
        await this.adapter.mkdir(this.directory);
      if ((await this.adapter.exists(path)) && (await this.adapter.read(path)) === data)
        return key;
      // A crash may have left an incomplete write at this exact destination.
      // Only the complete list above can produce this key.
      await this.adapter.write(path, data);
      if ((await this.adapter.read(path)) !== data) throw Error();
      return key;
    } catch {
      throw new Error(
        'Could not save import history. Check the plugin’s tracking folder and available disk space, then retry. No note was changed.'
      );
    }
  }
}
