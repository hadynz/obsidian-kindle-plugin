import { ee } from '~/eventEmitter';
import type { Book, Highlight, KindleFile, SyncMode } from '~/models';

import type { BookMatch } from './syncManager/bookIndex';
import type { PendingMatch } from './syncManager/matches';
import type { Outcome } from './syncManager/review';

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
  repaired?: boolean;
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
  readonly totals = { syncedCount: 0, highlightsAdded: 0, highlightsSynced: 0 };

  saved(book: Book, highlights: Highlight[], added: number): void {
    this.success(book, highlights.length, added);
    ee.emit('syncBookSuccess', book, highlights, added);
  }

  rejected(book: Book, reason: string): void {
    this.fail(book, reason);
    ee.emit('syncBookFailure', book, reason);
  }

  review(match: PendingMatch): void {
    const row = this.record(match.book);
    row.status = 'review';
    row.reason =
      match.reason === 'overlap'
        ? 'Passages at multiple locations match another book.'
        : match.reason === 'title'
        ? 'A similar title by the same author is already in the vault.'
        : !match.candidates.length
        ? 'The saved note could not be found.'
        : 'Check which note should receive these highlights.';
    ee.emit('syncBookReview', match);
  }

  reviewed({ match, added, error, destination }: Outcome): boolean {
    const row = this.results.get(match.book);
    if (row?.status !== 'review') return false;
    if (error) row.reason = error;
    else this.success(match.book, match.highlights.length, added, destination);
    return true;
  }

  finish(partial: boolean, warning?: string): void {
    this.warning = warning;
    if (partial || warning) ee.emit('syncSessionPartial', warning);
    else ee.emit('syncSessionSuccess', this);
  }

  stop(message: string): void {
    this.error = message;
    ee.emit('syncSessionFailure', message);
  }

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
    if (row.added !== undefined) return;
    this.totals.syncedCount++;
    this.totals.highlightsAdded += added;
    this.totals.highlightsSynced += found;
    if (target) row.destination = target;
    const created = row.destination?.via === 'created' || row.destination?.via === 'separate';
    row.status = added || row.repaired || created ? 'updated' : 'unchanged';
    row.found = found;
    row.added = added;
    row.reason = row.repaired
      ? 'Repaired the Kindle properties in the existing note.'
      : undefined;
  }

  fail(book: Book, reason: string): void {
    const row = this.results.get(book);
    if (row) {
      row.status = 'failed';
      row.reason = reason;
    }
  }
}
