import _ from 'lodash';
import moment from 'moment';

import type { Book } from '~/models';

// Safety net: force a full recheck at least this often, in case Amazon's "last accessed" date
// ever doesn't track a real content change the way we expect (e.g. a highlight swapped out for
// another on the same day, synced from a device that behaves differently, etc).
const REFRESH_INTERVAL_DAYS = 90;

// Books synced together also fall due together, so without a limit a whole library checked on one
// day would all be rechecked in a single sync 90 days later.
export const MAX_ROUTINE_RECHECKS = 50;

// Amazon's "last annotated date" is really a "last accessed" date - it updates whenever the
// book's notebook page is viewed, including by our own scrape. Comparing it against the date we
// last stored from a *previous* scrape means checking a book once poisons it forever: every
// subsequent sync sees "changed" (because we're the ones who changed it) and re-checks it again,
// which poisons it again. Comparing against our own `lastChecked` bookkeeping instead breaks the
// loop, since both values land on "today" at the moment we check, and only genuine outside
// activity after that point will move Amazon's date past it again.
const hasNewActivity = (remote: Book, vault: Book): boolean => {
  if (vault.lastChecked == null) {
    return true;
  }

  return (
    remote.lastAnnotatedDate != null &&
    moment(remote.lastAnnotatedDate).isAfter(vault.lastChecked, 'day')
  );
};

const isOverdue = (vault: Book): boolean =>
  vault.lastChecked != null &&
  moment().diff(vault.lastChecked, 'days') > REFRESH_INTERVAL_DAYS;

type SyncPlan = {
  books: Book[];
  /** Overdue books left for a later sync because of MAX_ROUTINE_RECHECKS */
  deferredCount: number;
};

/**
 * New books and books with new activity are always synced. Books that are only due a routine
 * recheck are limited to MAX_ROUTINE_RECHECKS per sync, longest-unchecked first.
 */
export const planSync = (remoteBooks: Book[], vaultBooks: Book[]): SyncPlan => {
  const vaultById = _.groupBy(vaultBooks, (book) => book.id);
  const unique = _.uniqBy(remoteBooks, (book) => book.id);

  const [priority, rest] = _.partition(unique, (remote) => {
    const matches = vaultById[remote.id];
    return matches == null || matches.some((vault) => hasNewActivity(remote, vault));
  });

  const overdue = rest.filter((remote) => vaultById[remote.id].some(isOverdue));
  const oldestFirst = _.sortBy(overdue, (remote) =>
    Math.min(...vaultById[remote.id].map((vault) => vault.lastChecked.getTime()))
  );
  const rechecks = oldestFirst.slice(0, MAX_ROUTINE_RECHECKS);

  return {
    books: [...priority, ...rechecks],
    deferredCount: overdue.length - rechecks.length,
  };
};

export const diffBooks = (remoteBooks: Book[], vaultBooks: Book[]): Book[] =>
  planSync(remoteBooks, vaultBooks).books;
