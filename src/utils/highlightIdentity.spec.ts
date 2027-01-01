import { withBlockIds } from './highlightIdentity';
import { kindleId, renderedReference } from './kindleId';

it('preserves historical passage IDs, including occurrence suffixes', () => {
  const entry = { text: 'Passage', id: '2345', location: '003–8' };
  const expected = '2345-l3-e7050d384863ec36bdf8';
  expect(
    withBlockIds([entry, { ...entry, note: 'extra', location: '3' }]).map((row) => row.id)
  ).toEqual([expected, expected + '-2']);
  expect(kindleId.exec('sample ^ref-' + expected)?.[1]).toBe('ref-' + expected);
  expect(renderedReference.exec('sample ^ref-custom')?.[1]).toBe('custom');
  expect(kindleId.test('sample ^ref-custom')).toBe(false);
});
