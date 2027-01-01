import { ee } from '~/eventEmitter';
import type { BookHighlight, Highlight } from '~/models';
import { sourceKey } from '~/utils/bookIdentity';
import { orderByLocation, startLocation, withBlockIds } from '~/utils/highlightIdentity';

import { importFiles } from '../importFiles';
import { syncCancellation } from '../syncCancellation';
import type SyncManager from '../syncManager';

import { parseNotebook } from './parseNotebook';

// Multiple snapshots of a book may overlap. Use the same identity as sync,
// including occurrence numbers for repeated passages within one export.
class Notebook {
  private rows = new Map<string, Highlight>();
  private notes = new Map<string, Set<string>>();

  add(highlights: Highlight[]) {
    const identified = withBlockIds(highlights);
    highlights.forEach((row, index) => {
      const key = identified[index].id;
      if (!this.rows.has(key)) this.rows.set(key, row);
      if (row.text && row.note) {
        const notes = this.notes.get(key) ?? new Set<string>();
        notes.add(row.note);
        this.notes.set(key, notes);
      }
    });
  }

  highlights(): Highlight[] {
    for (const [key, notes] of this.notes) {
      const row = this.rows.get(key);
      if (row) row.note = [...notes].join('\n\n');
    }
    const rows = [...this.rows.values()];
    return orderByLocation(rows, (row) => {
      const location = startLocation(row.location);
      return location === undefined ? undefined : Number(location);
    });
  }
}

export async function importHtml(manager: SyncManager, files: File[]): Promise<void> {
  if (!files.length) return;
  return importFiles(manager, 'kindle-html', async (run) => {
    const groups = new Map<string, { book: BookHighlight['book']; notebook: Notebook }>();
    const skipped: string[] = [];
    for (const [index, file] of files.entries()) {
      if (syncCancellation.isCancelled) break;
      ee.emit('syncLog', `Reading Kindle HTML file ${index + 1} of ${files.length}…`);
      let parsed: BookHighlight;
      try {
        parsed = parseNotebook(await file.text());
      } catch (error) {
        skipped.push(file.name);
        const reason = error instanceof Error ? error.message : 'Could not read file.';
        ee.emit('syncLog', `Skipped ${file.name}. ${reason}`);
        continue;
      }
      const key = sourceKey(parsed.book);
      const group = groups.get(key) ?? { book: parsed.book, notebook: new Notebook() };
      group.notebook.add(parsed.highlights);
      groups.set(key, group);
    }
    const bookHighlights = Array.from(groups.values(), ({ book, notebook }) => {
      const highlights = notebook.highlights();
      run.record(book).found = highlights.length;
      return { book, highlights };
    });
    const names = skipped.slice(0, 3).join(', ') + (skipped.length > 3 ? ', …' : '');
    const warning = skipped.length
      ? `Skipped ${skipped.length} unreadable HTML ${
          skipped.length === 1 ? 'file' : 'files'
        } (${names}). See Sync details.`
      : undefined;
    return { bookHighlights, warning };
  });
}
