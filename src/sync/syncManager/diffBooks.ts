import _ from 'lodash';
import moment from 'moment';

import type { Book } from '~/models';

import { legacyKey } from './bookIndex';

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
  return date && Number.isFinite(date.getTime()) ? moment(date).format(DAY) : '';
}

function isRecent(day: string, checked: string): boolean {
  return checked < moment.utc(day, DAY).add(2, 'days').format(DAY);
}

function matchesCheck(check: BookCheck, day: string, existing: Book | undefined): boolean {
  if (
    !day ||
    check?.annotated !== day ||
    typeof check.empty !== 'boolean' ||
    typeof check.checked !== 'string' ||
    !moment.utc(check.checked, DAY, true).isValid() ||
    (check.noteDate !== undefined &&
      check.noteDate !== '' &&
      (typeof check.noteDate !== 'string' || !moment.utc(check.noteDate, DAY, true).isValid()))
  )
    return false;

  if (!existing) return check.empty;
  const local = annotationDay(existing.lastAnnotatedDate);
  if (!local && existing.lastAnnotatedDate != null) return false;
  return local === (check.noteDate ?? day);
}

export const diffBooks = (
  remoteBooks: Book[],
  find: (book: Book) => Book | undefined | null,
  lastSyncDate: Date,
  checks: BookChecks = {},
  now = new Date()
): Book[] => {
  const newBooks: Book[] = [];
  const changed: Book[] = [];
  const recent: Book[] = [];
  const due: Book[] = [];
  const today = moment.utc(now).format(DAY);
  const cutoff = moment.utc(now).subtract(RECHECK_DAYS, 'days').format(DAY);
  const lastSync = moment.utc(lastSyncDate ?? now).format(DAY);

  for (const book of remoteBooks) {
    const existing = find(book);
    const day = annotationDay(book.lastAnnotatedDate);
    if (book.asin && Object.prototype.hasOwnProperty.call(checks, book.asin)) {
      const check = checks[book.asin];
      if (existing === null || !matchesCheck(check, day, existing) || check.checked > today) {
        (existing ? changed : newBooks).push(book);
      } else if (isRecent(day, check.checked)) {
        recent.push(book);
      } else if (check.checked <= cutoff) {
        due.push(book);
      }
      continue;
    }

    // Preserve the existing selection rules for notes from before per-book checks.
    if (!existing) newBooks.push(book);
    else if (
      (book.asin && !day) ||
      book.lastAnnotatedDate?.getTime() !== existing.lastAnnotatedDate?.getTime()
    )
      changed.push(book);
    else if (day && isRecent(day, lastSync)) recent.push(book);
  }
  const routine = _.sortBy(_.uniqBy(due, 'asin'), (book) => checks[book.asin].checked);
  return _.uniqBy(
    [...newBooks, ...changed, ...recent, ...routine.slice(0, MAX_ROUTINE_RECHECKS)],
    (book) => (book.asin ? 'asin:' + book.asin : legacyKey(book))
  );
};
