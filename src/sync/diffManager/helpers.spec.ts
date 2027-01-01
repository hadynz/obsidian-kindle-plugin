import type { Highlight } from '~/models';
import { withBlockIds } from '~/utils/highlightIdentity';

import { diffLists } from './helpers';

const passage = (location: string): Highlight => ({ text: 'Repeated', location, id: '234' });
const memo = (note: string): Highlight => ({ text: '', note, id: '0' });
const blocks = (items: Highlight[]) =>
  withBlockIds(items).map((h, i) => ({ line: i + 1, highlightId: h.id }));

it('distinguishes a repeated passage at a new location, including an earlier one', () => {
  const old = [passage('42')];
  const next = [passage('10'), ...old];
  const rendered = blocks(old);
  expect(diffLists(next, rendered)).toMatchObject([
    { remoteHighlight: { location: '10' }, nextRenderedHighlight: rendered[0] },
  ]);
  expect(diffLists(next, blocks(next))).toEqual([]);
  expect(diffLists([passage('42-50')], rendered)).toEqual([]);
});

it('uses note content when a highlight has no text or location', () => {
  const notes = [memo('one'), memo('two')];
  expect(diffLists(notes, blocks(notes.slice(0, 1)))).toMatchObject([
    { remoteHighlight: { note: 'two' } },
  ]);
  expect(diffLists(notes.slice().reverse(), blocks(notes))).toEqual([]);
});

it('consumes each legacy block only once and preserves its identity on repeat', () => {
  const old = { line: 5, highlightId: '234', location: '42' };
  const incoming = [passage('10'), passage('42')];
  const added = diffLists(incoming, [old]);
  expect(added).toMatchObject([
    { remoteHighlight: { location: '10' }, nextRenderedHighlight: old },
  ]);
  expect(
    diffLists(incoming, [old, { line: 2, highlightId: added[0].remoteHighlight.id }])
  ).toEqual([]);
  expect(diffLists([passage('10')], [old])).toHaveLength(1);
  expect(diffLists([passage('42'), passage(undefined)], [old])).toHaveLength(1);
});

it('preserves duplicate legacy references and assigns distinct new ones', () => {
  const incoming = [passage('10'), passage('42'), passage('66')];
  const old = [
    { line: 1, highlightId: '234' },
    { line: 4, highlightId: '234' },
  ];
  expect(diffLists(incoming, old)).toHaveLength(1);
  const same = [passage('1'), passage('1')];
  const refs = blocks(same);
  expect(refs[0].highlightId).not.toEqual(refs[1].highlightId);
  expect(diffLists(same, refs)).toEqual([]);
});

it('distinguishes different text even with the same old checksum and position', () => {
  const first = passage('45');
  const other = { ...first, text: 'Another passage' };
  expect(diffLists([other], blocks([first]))).toHaveLength(1);
  expect(
    diffLists([other, first], [{ line: 1, highlightId: first.id, content: first.text }])
  ).toMatchObject([{ remoteHighlight: { text: other.text } }]);
});

it('uses existing location anchors when the export contains only new rows', () => {
  const rows = [
    { line: 3, highlightId: 'a', location: '20' },
    { line: 8, highlightId: 'b', location: '100' },
  ];
  const additions = [passage('2'), passage('30'), passage('200')];
  expect(diffLists(additions, rows, true).map((d) => d.nextRenderedHighlight?.line)).toEqual([
    3,
    8,
    undefined,
  ]);
  expect(diffLists(additions, rows).map((d) => d.nextRenderedHighlight)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

it('keeps a nearer existing location ahead of the next anchor in a partial export', () => {
  const [later] = blocks([passage('500')]);
  const anchor = { line: 1, highlightId: 'earlier', location: '200' };
  const diff = diffLists(
    [passage('30'), passage('500')],
    [anchor, { ...later, location: '500' }],
    true
  );
  expect(diff[0].nextRenderedHighlight).toBe(anchor);
});
