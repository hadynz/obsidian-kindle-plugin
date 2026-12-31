import type { Book } from '~/models';

import { BookIndex } from './bookIndex';

const amazon = { title: 'Éva’s Story – Part 1', author: 'Jo Doe', id: '1', asin: 'A' };
const device = {
  title: "E\u0301VA's  Story - Part 1 (Kindle Edition)",
  author: 'JO\u00a0Doe',
  id: '2',
};

const index = (notes: Book[], incoming: Book[]) =>
  new BookIndex(notes, (book) => book, incoming);

it('recognizes a unique title formatting difference in either direction', () => {
  expect(index([amazon], [device]).find(device)).toBe(amazon);
  expect(index([device], [amazon]).find(amazon)).toBe(device);
});

it('recognizes a simple surname-first author without discarding middle names', () => {
  const surnameFirst = { ...device, author: 'Doe, Jo' };
  expect(index([amazon], [surnameFirst]).find(surnameFirst)).toBe(amazon);
  expect(index([surnameFirst], [amazon]).find(amazon)).toBe(surnameFirst);
  const other = { ...device, author: 'Jo Marie Doe' };
  expect(index([amazon], [other]).find(other)).toBeUndefined();
});

it('preserves meaningful differences between books', () => {
  for (const changed of [
    { ...device, author: 'Someone Else' },
    { ...device, title: 'Éva’s Story – Part 2' },
    { ...device, title: 'Éva’s Story – Part 1 (Second Edition)' },
  ]) {
    expect(index([amazon], [changed]).find(changed)).toBeUndefined();
    expect(index([changed], [amazon]).find(amazon)).toBeUndefined();
  }
});

it('does not attach identical titles to a conflicting author', () => {
  const other = { ...amazon, asin: undefined, author: 'Another Author' };
  expect(index([amazon], [other]).find(other)).toBeNull();
  expect(index([other], [amazon]).find(amazon)).toBeNull();
});

it('never picks one of several matching notes or incoming editions', () => {
  const edition = { ...device, asin: 'B' };
  const clippings = { ...amazon, asin: undefined };
  expect(index([edition, amazon], [device]).find(device)).toBeNull();
  expect(index([device, clippings], [amazon]).find(amazon)).toBeNull();
  expect(index([device, amazon], [device]).find(device)).toBeNull();
  const books = index([device], [amazon, edition]);
  expect(books.find(amazon)).toBeNull();
  expect(books.find(edition)).toBeNull();
  const notes = index([amazon], [device, clippings]);
  expect(notes.find(device)).toBeNull();
  expect(notes.find(clippings)).toBeNull();
});

it('keeps ASIN authoritative and does not loosen same-source matching', () => {
  const edition = { ...device, asin: 'B' };
  expect(index([amazon], [edition]).find(edition)).toBeUndefined();
  expect(index([device], [amazon, amazon]).find(amazon)).toBe(device);
  expect(index([amazon, edition, device], [amazon, edition]).find(amazon)).toBe(amazon);
  const clippings = { ...amazon, asin: undefined };
  expect(index([device], [clippings]).find(clippings)).toBeUndefined();
});

it.each([
  ['Éva’s Story', 'Éva’s Story – Part 1'],
  ['Getting Things Done', 'Getting Things Done: The Art of Stress-Free Productivity'],
  ['Outliers', 'Outliers: The Story of Success'],
  ['The Three Body Problem', 'The Three-Body Problem'],
  ['A story', 'A story — A memoir'],
  ['三体', '三体：地球往事'],
  ['Éva’s Story – Part 1', 'Éva’s Story – Part 1: A Memoir'],
])('holds %s for review in both directions without choosing a note', (short, full) => {
  const cloud = { ...amazon, title: full };
  const local = { ...device, title: short, author: 'Doe, Jo' };
  for (const [existing, incoming] of [
    [cloud, local],
    [local, cloud],
  ]) {
    const books = index([existing], [incoming]);
    expect(books.match(incoming)).toEqual({
      kind: 'review',
      reason: 'title',
      candidates: [existing],
    });
    expect(books.find(incoming)).toBeNull();
  }
});

it('does not suggest a plain prefix, conflicting credit or different ASIN', () => {
  const cloud = { ...amazon, title: 'Dune' };
  for (const incoming of [
    { ...device, title: 'Dune Messiah' },
    { ...device, title: 'Dune: The Novel', author: 'Someone Else' },
    { ...device, title: 'Dune: The Novel', author: '' },
    { ...amazon, title: 'Dune: The Novel', asin: 'B' },
  ])
    expect(index([cloud], [incoming]).match(incoming)).toEqual({ kind: 'new' });
});

it('retains every candidate and gives an exact ASIN priority over them', () => {
  const first = { ...device, title: 'Home: A Memoir' };
  const second = { ...device, title: 'Home: A Story' };
  const incoming = { ...amazon, title: 'Home' };
  expect(index([first, second], [incoming]).match(incoming)).toEqual({
    kind: 'review',
    reason: 'title',
    candidates: [first, second],
  });
  expect(index([first, second, amazon], [incoming]).match(incoming)).toEqual({
    kind: 'matched',
    item: amazon,
  });
});

it('holds incomplete cross-source identities for review instead of creating another note', () => {
  for (const changed of [
    { ...device, author: undefined },
    { ...device, title: amazon.title },
  ]) {
    expect(index([amazon], [changed]).match(changed).kind).toBe('review');
    expect(index([changed], [amazon]).match(amazon).kind).toBe('review');
  }
});

it('distinguishes same-title device books by author on partial and repeated imports', () => {
  const first = { ...device, author: 'Ada Smith' };
  const second = { ...device, author: 'Sam Jones' };
  const other = { ...device, author: 'Jones, Sam' };
  const unknown = { ...device, author: '' };
  expect(index([first], [other]).match(other).kind).toBe('new');
  const books = index([first, second], [first, other]);
  expect(books.find(first)).toBe(first);
  expect(books.find(other)).toBe(second);
  expect(books.find(unknown)).toBeNull();
  expect(index([unknown], [first, other]).find(first)).toBeNull();
  expect(index([first, first], [first]).find(first)).toBeNull();
});

it('does not offer a different ASIN when a device note and another edition coexist', () => {
  const copy = { ...amazon, asin: 'B' };
  expect(index([copy, device], [amazon]).match(amazon)).toEqual({
    kind: 'review',
    reason: 'ambiguous',
    candidates: [device],
  });
});
