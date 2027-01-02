import type { Book } from '~/models';
import { sourceKey } from '~/utils/bookIdentity';

export type BookCheck = {
  annotated: string;
  checked: string;
  empty: boolean;
  // A no-op can leave an older date (or no date) in the note.
  noteDate?: string;
};
// A null entry forces a retry even when an existing note has the same date.
export type BookChecks = Record<string, BookCheck | null>;

const RECHECK_DAYS = 90;
const MAX_ROUTINE_RECHECKS = 50;
const DAY = 'YYYY-MM-DD';

// Amazon and the note give a calendar date, parsed at local midnight.
// Compare those dates to UTC check days without shifting them across a day.
export function annotationDay(date?: Date): string {
  return date && Number.isFinite(date.getTime()) ? window.moment(date).format(DAY) : '';
}

function isRecent(day: string, checked: string): boolean {
  return checked < window.moment.utc(day, DAY).add(2, 'days').format(DAY);
}

function matchesCheck(check: BookCheck, day: string, existing: Book | undefined): boolean {
  if (
    !day ||
    check?.annotated !== day ||
    typeof check.empty !== 'boolean' ||
    typeof check.checked !== 'string' ||
    !window.moment.utc(check.checked, DAY, true).isValid() ||
    (check.noteDate !== undefined &&
      check.noteDate !== '' &&
      (typeof check.noteDate !== 'string' ||
        !window.moment.utc(check.noteDate, DAY, true).isValid()))
  )
    return false;

  if (!existing) return check.empty;
  const local = annotationDay(existing.lastAnnotatedDate);
  if (!local && existing.lastAnnotatedDate != null) return false;
  return local === (check.noteDate ?? day);
}

function uniqueBooks(books: Book[]): Book[] {
  const seen = new Set<string>();
  return books.filter((book) => {
    const key = sourceKey(book);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const diffBooks = (
  remoteBooks: Book[],
  find: (book: Book) => Book | undefined | null,
  lastAmazonSync: Date | undefined,
  checks: BookChecks = {},
  now = new Date()
): Book[] => {
  const newBooks: Book[] = [];
  const changed: Book[] = [];
  const recent: Book[] = [];
  const due: { book: Book; checked: string }[] = [];
  const today = window.moment.utc(now).format(DAY);
  const cutoff = window.moment.utc(now).subtract(RECHECK_DAYS, 'days').format(DAY);
  // Upgrades have no trustworthy source for the old shared timestamp.
  // Keep the first-run window instead of fetching every unchanged note.
  const lastSync = lastAmazonSync ? window.moment.utc(lastAmazonSync).format(DAY) : today;

  for (const book of remoteBooks) {
    const existing = find(book);
    // A library listing has no annotation history. Only create missing notes.
    // Never suppress the first import after opting in because of an empty check.
    if (book.amazonSource === 'library') {
      if (!existing) newBooks.push(book);
      continue;
    }
    const day = annotationDay(book.lastAnnotatedDate);
    if (book.asin && Object.prototype.hasOwnProperty.call(checks, book.asin)) {
      const check = checks[book.asin];
      if (
        existing === null ||
        (book.amazonSource === 'both' && !existing && check?.empty) ||
        !check ||
        !matchesCheck(check, day, existing) ||
        check.checked > today
      ) {
        (existing ? changed : newBooks).push(book);
      } else if (isRecent(day, check.checked)) {
        recent.push(book);
      } else if (check.checked <= cutoff) {
        due.push({ book, checked: check.checked });
      }
      continue;
    }

    // For a legacy note with no check, a file import or single-note sync
    // cannot prove that Amazon's last day of annotations was downloaded.
    if (!existing) newBooks.push(book);
    else if (
      (book.asin && !day) ||
      book.lastAnnotatedDate?.getTime() !== existing.lastAnnotatedDate?.getTime()
    )
      changed.push(book);
    else if (day && isRecent(day, lastSync)) recent.push(book);
  }
  const routine = uniqueBooks(
    due.sort((a, b) => a.checked.localeCompare(b.checked)).map((entry) => entry.book)
  );
  return uniqueBooks([
    ...newBooks,
    ...changed,
    ...recent,
    ...routine.slice(0, MAX_ROUTINE_RECHECKS),
  ]);
};
