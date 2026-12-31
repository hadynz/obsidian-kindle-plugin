import type { Book, KindleFile, SyncMode } from '~/models';

import type { BookMatch } from './syncManager/bookIndex';

export type BookStatus =
  | 'updated'
  | 'unchanged'
  | 'ignored'
  | 'review'
  | 'failed'
  | 'incomplete';
export type Destination = {
  path: string;
  via: 'asin' | 'title' | 'saved' | 'created' | 'chosen' | 'separate';
};

// Counts describe this import only. Undefined means we never obtained that count.
export type BookOutcome = {
  book: Book;
  status: BookStatus;
  notebookPage?: number;
  firstLine?: number;
  found?: number;
  unavailable?: number;
  added?: number;
  destination?: Destination;
  reason?: string;
};

export function destination(
  book: Book,
  result: BookMatch<KindleFile>
): Destination | undefined {
  if (result.kind !== 'matched') return;
  return {
    path: result.item.file.path,
    via: result.remembered
      ? 'saved'
      : book.asin && book.asin === result.item.book.asin
      ? 'asin'
      : 'title',
  };
}

// The planner, importer and deferred review keep the same Book object. Using
// that identity also prevents a previous run's review from changing this run.
export class SyncRun {
  readonly started = Date.now();
  readonly results = new Map<Book, BookOutcome>();
  warning?: string;
  error?: string;
  cancelled = false;

  constructor(
    readonly mode: SyncMode,
    readonly folder: string,
    readonly region?: string,
    readonly retry = false
  ) {}

  record(book: Book): BookOutcome {
    let row = this.results.get(book);
    if (!row) {
      row = { book, status: 'incomplete' };
      this.results.set(book, row);
    }
    return row;
  }

  success(book: Book, found: number, added: number, target?: Destination): void {
    const row = this.results.get(book);
    if (!row) return;
    row.status = added ? 'updated' : 'unchanged';
    row.found = found;
    row.added = added;
    row.reason = undefined;
    if (target) row.destination = target;
  }

  fail(book: Book, reason: string): void {
    const row = this.results.get(book);
    if (row) {
      row.status = 'failed';
      row.reason = reason;
    }
  }
}
