import type { Book, Highlight, KindleFile, SyncMode } from '~/models';
import { sourceKey } from '~/utils/bookIdentity';

import type { BookIndex } from './bookIndex';

export type PendingMatch = {
  mode?: SyncMode;
  book: Book;
  highlights: Highlight[];
  reason?: BookMatchError['reason'];
  candidates: KindleFile[];
  folder: string;
};

export type SavedMatch = {
  folder: string;
  source: string;
  title: string;
  author: string;
  target: string;
  path: string;
  separate: boolean;
  pinned: boolean;
};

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

// Match by identity across renames. When the reader chose between copies
// of the same edition the original path must also agree.
export function useSavedMatches(
  index: BookIndex<KindleFile>,
  notes: KindleFile[],
  saved: SavedMatch[]
): void {
  if (!saved.length) return;
  const byIdentity = new Map<string, KindleFile[]>();
  for (const note of notes) {
    const key = sourceKey(note.book);
    const items = byIdentity.get(key) ?? [];
    items.push(note);
    byIdentity.set(key, items);
  }
  for (const rule of saved) {
    const targets = byIdentity.get(rule.target) ?? [];
    const exact = targets.find((file) => file.file.path === rule.path);
    const selected = exact ?? (!rule.pinned && targets.length === 1 ? targets[0] : undefined);
    const amazon = rule.source.startsWith('asin:');
    if (amazon && selected?.book.asin && rule.source !== rule.target) continue;
    // A real Amazon edition takes priority over an older link to a device book.
    if (amazon && rule.source !== rule.target && byIdentity.has(rule.source)) continue;
    index.prefer(rule.source, selected, targets);
  }
}
