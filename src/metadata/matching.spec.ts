import { bestMatch } from './matching';

const book = { title: 'Letters of Winter (Book 2): A novel', author: 'Pérez, Frances' };
const original = { title: 'Letters of Winter', author: 'F. Perez' };

it('matches alternative credits and editions and picks the strongest title', () => {
  const other = { ...original, title: 'Winter Letters Abroad' };
  expect(bestMatch(book, [other, original])).toBe(original);
  expect(
    bestMatch({ ...book, author: 'Sam Kline and Frances Pérez' }, [
      { ...original, author: 'F. Perez & J. Hill' },
    ])
  ).toBeDefined();
});

it.each([
  ['Letters of Winter', 'F. Doe'],
  ['Letters of Winter (Analysis)', 'F. Perez'],
  ['Letters of Winter: Summary and Study Guide', 'F. Perez'],
  ['Letters of Winter (Book 3)', 'F. Perez'],
  ['Letters of Winter: Volume 1', 'F. Perez'],
  ['Only Winter', 'F. Perez'],
  ['Spring Travels', 'F. Perez'],
])('rejects an uncertain match for %s by %s', (title, author) => {
  expect(bestMatch(book, [{ title, author }])).toBeUndefined();
});

it('keeps a true study guide when the reader imported one', () => {
  const guide = { ...original, title: 'Letters of Winter: Study Guide' };
  expect(bestMatch(guide, [original, guide])).toBe(guide);
});

it('rejects ties between books or authors when the query does not resolve them', () => {
  const other = { ...original, title: 'Letters of Winter: Another story' };
  const unattributed = { ...original, author: '' };
  expect(bestMatch(book, [original, other])).toBeUndefined();
  expect(
    bestMatch(unattributed, [original, { ...original, author: 'Jay Smith' }])
  ).toBeUndefined();
  expect(bestMatch(unattributed, [original])).toBe(original);
});

it('does not confuse a single-word title with a sequel', () => {
  expect(
    bestMatch({ ...original, title: 'Storm' }, [{ ...original, title: 'Storm Rising' }])
  ).toBeUndefined();
});

it('keeps non-Latin letters and digits in the title', () => {
  const item = { title: '十月の手紙', author: '山田 花子' };
  expect(bestMatch(item, [{ ...item, title: '十一月の手紙' }, item])).toBe(item);
});

it('does not mix up numbered sequels, or an analysis of a guide with the original', () => {
  const numbered = { ...original, title: 'Letters of Winter 3' };
  expect(bestMatch(numbered, [{ ...numbered, title: 'Letters of Winter 2' }])).toBeUndefined();
  const guide = { ...original, title: 'Letters of Winter Guide' };
  expect(
    bestMatch(guide, [{ ...guide, title: 'Letters of Winter Guide: Summary' }])
  ).toBeUndefined();
});
