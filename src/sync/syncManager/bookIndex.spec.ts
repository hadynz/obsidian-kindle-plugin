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

it('requires an author for changed titles and preserves meaningful differences', () => {
  for (const changed of [
    { ...device, author: undefined },
    { ...device, author: 'Someone Else' },
    { ...device, title: 'Éva’s Story' },
    { ...device, title: 'Éva’s Story – Part 2' },
    { ...device, title: 'Éva’s Story – Part 1 (Second Edition)' },
    { ...device, title: 'Éva’s Story – Part 1: A Memoir' },
    { ...device, title: amazon.title }, // identical title with the wrong checksum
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
