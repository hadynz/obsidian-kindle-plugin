import type { Book } from '~/models';

import { BookIndex } from './bookIndex';
import { diffBooks as selectBooks } from './diffBooks';

function diffBooks(remote: Book[], vault: Book[], lastSync: Date): Book[] {
  const index = new BookIndex(vault, (book) => book, remote);
  return selectBooks(remote, (book) => index.find(book), lastSync);
}

const book = (id: string, lastAnnotatedDate?: Date): Book => {
  return {
    id,
    title: 'Title ' + id,
    author: 'Taylor Smith',
    lastAnnotatedDate,
  };
};

describe('diffBooks', () => {
  it('New remote books are always filtered for sync', () => {
    const remoteBooks = [book('1'), book('2'), book('3')];
    const vaultBooks = [book('1')];

    const actualBooks = diffBooks(remoteBooks, vaultBooks, new Date());
    expect(actualBooks.map((a) => a.id)).toEqual(['2', '3']);
  });

  it('No books to sync if remote and vault are identical', () => {
    const remoteBooks = [book('1'), book('2'), book('3')];
    const vaultBooks = [book('1'), book('2'), book('3')];

    const actualBooks = diffBooks(remoteBooks, vaultBooks, new Date());
    expect(actualBooks).toHaveLength(0);
  });

  it('Books with same last annotated date on same day as last sync will always be filtered for sync', () => {
    const remoteBooks = [book('1', new Date('October 25, 2021'))];
    const vaultBooks = [book('1', new Date('October 25, 2021'))];
    const lastSyncDate = new Date('Tue Oct 25 2021 18:58:18 GMT+1300');

    const actualBooks = diffBooks(remoteBooks, vaultBooks, lastSyncDate);
    expect(actualBooks.map((a) => a.id)).toEqual(['1']);
  });

  it('Books with same last annotated date a day before last sync will always be filtered for sync', () => {
    const remoteBooks = [book('1', new Date('October 25, 2021'))];
    const vaultBooks = [book('1', new Date('October 25, 2021'))];
    const lastSyncDate = new Date('Tue Oct 26 2021 18:58:18 GMT+1300');

    const actualBooks = diffBooks(remoteBooks, vaultBooks, lastSyncDate);
    expect(actualBooks.map((a) => a.id)).toEqual(['1']);
  });

  it('Books with same last annotated date two days before last sync will not be filtered for sync', () => {
    const remoteBooks = [book('1', new Date('October 25, 2021'))];
    const vaultBooks = [book('1', new Date('October 25, 2021'))];
    const lastSyncDate = new Date('Tue Oct 27 2021 18:58:18 GMT+1300');

    const actualBooks = diffBooks(remoteBooks, vaultBooks, lastSyncDate);
    expect(actualBooks.map((a) => a.id)).toHaveLength(0);
  });

  it('Books with different last annotated dates are filtered for sync', () => {
    const remoteBooks = [book('1', new Date('October 19, 2018'))];
    const vaultBooks = [book('1', new Date('August 6, 2018'))];

    const actualBooks = diffBooks(remoteBooks, vaultBooks, new Date());
    expect(actualBooks.map((a) => a.id)).toEqual(['1']);
  });
});

it('keeps both books when the title checksums collide', () => {
  const one = { ...book('1', new Date(2019, 1, 1)), asin: 'A' };
  const two = { ...book('1', new Date(2019, 1, 1)), asin: 'B' };
  expect(diffBooks([one, two], [], new Date())).toEqual([one, two]);
  expect(diffBooks([one, two], [two], new Date())).toEqual([one]);
});

it('recognizes a changed title by ASIN and rejects an unrelated legacy checksum', () => {
  const old = { ...book('1', new Date(2019, 1, 1)), asin: 'A' };
  const renamed = { ...book('2', new Date(2019, 1, 1)), asin: 'A' };
  expect(diffBooks([renamed], [old], new Date())).toEqual([]);
  expect(diffBooks([old], [{ ...book('1'), title: 'Different' }], new Date())).toEqual([old]);
});

it('does not let multiple editions share one legacy note', () => {
  const legacy = book('1', new Date(2019, 1, 1));
  const editions = [
    { ...legacy, asin: 'A' },
    { ...legacy, asin: 'B' },
  ];
  expect(diffBooks(editions, [legacy], new Date())).toEqual(editions);
  expect(diffBooks([editions[0]], [legacy], new Date())).toEqual([]);
});

describe('per-book Amazon checks', () => {
  const remote = { ...book('1', new Date(2024, 2, 9)), asin: 'A' };
  const check = { annotated: '2024-03-09', checked: '2024-03-11', empty: false };
  const now = new Date('2024-06-08T23:59:00Z');

  it('plans a missing library note despite an old empty check and skips existing library-only books', () => {
    const both = { ...remote, amazonSource: 'both' as const };
    const library = {
      ...remote,
      amazonSource: 'library' as const,
      lastAnnotatedDate: undefined,
    };
    const empty = { A: { ...check, empty: true } };
    for (const incoming of [both, library]) {
      expect(selectBooks([incoming], () => undefined, now, empty, now)).toEqual([incoming]);
      expect(selectBooks([incoming], () => null, now, empty, now)).toEqual([incoming]);
    }
    expect(selectBooks([library], () => library, now, {}, now)).toEqual([]);
    expect(selectBooks([remote], () => library, now, {}, now)).toEqual([remote]);
  });

  it('skips a confirmed empty notebook until its date changes in either direction', () => {
    const empty = { A: { ...check, empty: true } };
    expect(selectBooks([remote], () => undefined, now, empty, now)).toEqual([]);
    expect(selectBooks([remote], () => remote, now, empty, now)).toEqual([]);
    for (const day of [8, 10]) {
      const updated = { ...remote, lastAnnotatedDate: new Date(2024, 2, day) };
      expect(selectBooks([updated], () => undefined, now, empty, now)).toEqual([updated]);
      expect(selectBooks([updated], () => updated, now, { A: check }, now)).toEqual([updated]);
    }
  });

  it('retries deleted notes and ambiguous matches, even if an ambiguous notebook was empty', () => {
    expect(selectBooks([remote], () => undefined, now, { A: check }, now)).toEqual([remote]);
    const empty = { A: { ...check, empty: true } };
    expect(selectBooks([remote], () => null, now, empty, now)).toEqual([remote]);
  });

  it('only skips the same local date left by a no-op', () => {
    const older = { ...remote, lastAnnotatedDate: new Date(2024, 2, 1) };
    const undated = { ...remote, lastAnnotatedDate: undefined };
    const noOp = { A: { ...check, noteDate: '2024-03-01' } };
    expect(selectBooks([remote], () => older, now, noOp, now)).toEqual([]);
    expect(selectBooks([remote], () => older, now, { A: check }, now)).toEqual([remote]);
    expect(selectBooks([remote], () => undated, now, noOp, now)).toEqual([remote]);
    const missingDate = { A: { ...check, noteDate: '' } };
    expect(selectBooks([remote], () => undated, now, missingDate, now)).toEqual([]);
  });

  it('uses the individual UTC check day across daylight saving time, even after later syncs', () => {
    for (const checked of ['2024-03-09', '2024-03-10']) {
      const checks = { A: { ...check, checked, empty: true } };
      expect(selectBooks([remote], () => undefined, now, checks, now)).toEqual([remote]);
      expect(selectBooks([remote], () => remote, now, checks, now)).toEqual([remote]);
    }
    expect(selectBooks([remote], () => remote, now, { A: check }, now)).toEqual([]);
  });

  it('retries missing and invalid Amazon dates even with a check', () => {
    for (const lastAnnotatedDate of [undefined, new Date(NaN)]) {
      const invalid = { ...remote, lastAnnotatedDate };
      const checks = { A: { ...check, annotated: '', empty: true } };
      expect(selectBooks([invalid], () => invalid, now, checks, now)).toEqual([invalid]);
      expect(selectBooks([invalid], () => invalid, now)).toEqual([invalid]);
    }
  });

  it('retries invalid checks even when the local and remote dates match', () => {
    for (const invalid of [
      null,
      {},
      { ...check, empty: 'false' },
      { ...check, checked: '2024-02-30' },
      { ...check, checked: '2024-06-09' },
      { ...check, noteDate: null },
      { ...check, annotated: '' },
    ]) {
      const checks = { A: invalid as typeof check };
      expect(selectBooks([remote], () => remote, now, checks, now)).toEqual([remote]);
    }
  });

  it('limits only routine rechecks to 50 distinct books, oldest first, starting on day 90', () => {
    const due = Array.from({ length: 51 }, (_, i) => ({ ...remote, asin: String(i) }));
    const oldest = { ...remote, asin: 'oldest' };
    const fresh = { ...remote, asin: 'new' };
    const changed = { ...remote, asin: 'changed' };
    const recent = { ...remote, asin: 'recent' };
    const checks = {
      ...Object.fromEntries(due.map((b) => [b.asin, check])),
      oldest: { ...check, checked: '2024-03-10', empty: true, annotated: '2024-03-01' },
      changed: { ...check, annotated: '2024-03-08' },
      recent: { ...check, checked: '2024-03-10' },
    };
    const onDay90 = new Date('2024-06-09T00:00:00Z');
    oldest.lastAnnotatedDate = new Date(2024, 2, 1);
    const books = [due[0], ...due, recent, changed, fresh, oldest];
    const find = (b: Book) => (b === oldest || b === fresh ? undefined : b);
    const selected = selectBooks(books, find, now, checks, onDay90);
    expect(selected).toEqual([fresh, changed, recent, oldest, ...due.slice(0, 49)]);
  });
});

it('uses the first-run window for unverified dates without redownloading an old library', () => {
  const today = new Date('2026-04-05T12:00:00Z');
  const old = Array.from({ length: 500 }, (_, i) => ({
    ...book(String(i), new Date(2020, 2, 1)),
    asin: 'OLD' + String(i),
  }));
  const recent = { ...book('recent', new Date(2026, 3, 4)), asin: 'RECENT' };
  expect(selectBooks([...old, recent], (b) => b, undefined, {}, today)).toEqual([recent]);
});
