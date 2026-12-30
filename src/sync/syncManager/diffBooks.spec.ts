import faker from 'faker';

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
    author: faker.name.findName(),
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
