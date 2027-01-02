import type { BookOutcome, BookStatus, Destination, SyncRun } from '~/sync/outcomes';

export const categories: Record<BookStatus, { label: string; icon: string }> = {
  updated: { label: 'Updated', icon: 'book-plus' },
  unchanged: { label: 'Unchanged', icon: 'check-check' },
  ignored: { label: 'Ignored', icon: 'eye-off' },
  review: { label: 'Awaiting review', icon: 'files' },
  failed: { label: 'Failed', icon: 'alert-circle' },
  incomplete: { label: 'Not completed', icon: 'circle-dashed' },
};

export const method: Record<Destination['via'], string> = {
  created: 'Created a new note',
  title: 'Matched by title and, when available, author',
  asin: 'Matched by Amazon ASIN',
  saved: 'Used a saved choice',
  chosen: 'Selected during review',
  separate: 'Kept separate during review',
};

export function count(n: number, what: string): string {
  return `${n.toLocaleString()} ${what}${n === 1 ? '' : 's'}`;
}

type Summary = {
  rows: BookOutcome[];
  groups: { label: string; icon: string; status: BookStatus; rows: BookOutcome[] }[];
  added: number;
  emptyNotes: number;
  unavailable: number;
  failures: BookOutcome[];
  warning: boolean;
  title: string;
};

export function summarise(run: SyncRun): Summary {
  const rows = [...run.results.values()];
  const groups = (Object.keys(categories) as BookStatus[])
    .map((status) => ({
      ...categories[status],
      status,
      rows: rows.filter((row) => row.status === status),
    }))
    .filter((group) => group.rows.length);
  const added = rows.reduce((n, row) => n + (row.added ?? 0), 0);
  const emptyNotes = rows.filter(
    (row) =>
      row.status === 'updated' &&
      row.found === 0 &&
      (row.destination?.via === 'created' || row.destination?.via === 'separate')
  ).length;
  const repaired = rows.filter((row) => row.repaired && row.status === 'updated').length;
  const unavailable = rows.reduce((n, row) => n + (row.unavailable ?? 0), 0);
  const failures = rows.filter((row) => row.status === 'failed');
  const interrupted = run.cancelled || run.error;
  const warning = !!(run.warning || failures.length || unavailable || run.error);
  const title = run.cancelled
    ? 'Sync cancelled'
    : interrupted
    ? 'Sync stopped'
    : added
    ? count(added, 'highlight') + ' added'
    : emptyNotes
    ? count(emptyNotes, 'book note') + ' created'
    : repaired
    ? count(repaired, 'note') + ' repaired'
    : warning || rows.some((row) => row.status !== 'unchanged') || !rows.length
    ? 'No highlights added'
    : 'All up to date';
  return { rows, groups, added, emptyNotes, unavailable, failures, warning, title };
}

const normalise = (value: string) =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
export function search(rows: BookOutcome[], query: string): BookOutcome[] {
  const term = normalise(query);
  if (!term) return rows;
  return rows.filter(({ book, destination }) =>
    [book.title, book.author, book.asin, destination?.path].some(
      (field) => field && normalise(field).includes(term)
    )
  );
}

export function explain(row: BookOutcome, run: SyncRun): string {
  if (row.reason) return row.reason;
  if (row.status === 'ignored')
    return 'The title matched your ignored books list in Library settings.';
  if (row.status === 'incomplete')
    return run.cancelled
      ? 'Sync was cancelled before this book finished.'
      : 'Sync stopped before this book finished.';
  if (row.status === 'failed') return 'This book could not be synced.';
  if (row.status === 'review') return 'Choose how to import this book in Review matches.';
  if (row.status === 'updated' && row.found === 0)
    return 'Created a book note without highlights. Future syncs will add new annotations here.';
  if (row.added) return count(row.added, 'highlight') + ' added to the note.';
  if (row.unavailable && !row.found)
    return 'Amazon did not provide any readable highlights or notes.';
  if (row.found === 0)
    return run.mode === 'amazon'
      ? 'Amazon returned no highlights or notes for this book.'
      : 'No highlights or notes were available to import.';
  return 'All highlights and notes found in this import were already tracked.';
}

export function missingHint(run: SyncRun): string {
  if (run.retry)
    return 'This retry only includes the selected books. Run a full sync to search the entire notebook.';
  if (run.error || run.cancelled)
    return 'Sync stopped early. Try a full sync to see every book.';
  if (run.mode === 'kindle-html')
    return 'Check that you selected the right Kindle HTML exports. Look for skipped files in Sync details.';
  return run.mode === 'amazon'
    ? 'Check your Amazon account and region. To include ebooks outside Kindle Notebook, choose All books in my Kindle library under Sync settings.'
    : 'Check the title in My Clippings.txt and look for skipped lines in the summary. Entries without a readable book title may be missing.';
}
