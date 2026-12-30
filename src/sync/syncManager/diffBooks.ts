import _ from 'lodash';
import moment from 'moment';

import type { Book } from '~/models';

import { legacyKey } from './bookIndex';

const isSameDate = (date1: Date | undefined, date2: Date | undefined): boolean => {
  return date1?.getTime() === date2?.getTime();
};

const updatedSince = (book: Book, lastSyncDate: Date): boolean => {
  if (book.lastAnnotatedDate != null) {
    return moment(lastSyncDate)
      .startOf('day')
      .subtract(1, 'd')
      .isSameOrBefore(book.lastAnnotatedDate);
  }
  return false;
};

export const diffBooks = (
  remoteBooks: Book[],
  find: (book: Book) => Book | undefined,
  lastSyncDate: Date
): Book[] => {
  const newBooks: Book[] = [];
  const changed: Book[] = [];
  const recent: Book[] = [];
  for (const book of remoteBooks) {
    const existing = find(book);
    if (!existing) newBooks.push(book);
    else if (
      (book.asin && !book.lastAnnotatedDate) ||
      !isSameDate(book.lastAnnotatedDate, existing.lastAnnotatedDate)
    )
      changed.push(book);
    else if (updatedSince(book, lastSyncDate)) recent.push(book);
  }
  return _.uniqBy([...newBooks, ...changed, ...recent], (book) =>
    book.asin ? 'asin:' + book.asin : legacyKey(book)
  );
};
