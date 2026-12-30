import { readMyClippingsFile } from '@hadynz/kindle-clippings';

import { groupClippings } from './groupClippings';

const entry = (type: string, location: string, content: string) =>
  [
    'Example (Person)',
    '- Your ' +
      type +
      ' on Location ' +
      location +
      ' | Added on Monday, January 2, 2023 1:00:00 PM',
    '',
    content,
    '==========',
    '',
  ].join('\n');

it('keeps standalone notes even for a book containing only notes', () => {
  const note = entry('Note', '7', 'One');
  const [book] = groupClippings(readMyClippingsFile(note + note + entry('Note', '8', 'Two')));
  expect(book.annotations).toMatchObject([
    { content: '', note: 'One' },
    { content: '', note: 'Two' },
  ]);
});

it('pairs a note with a single highlight range without overwriting a previous note', () => {
  const input =
    entry('Highlight', '3-9', 'Text') + entry('Note', '7', 'One') + entry('Note', '7', 'Two');
  const [book] = groupClippings(readMyClippingsFile(input));
  expect(book.annotations).toMatchObject([
    { content: 'Text', note: 'One' },
    { content: '', note: 'Two' },
  ]);
});

it('keeps repeated text on different pages without a location', () => {
  const page = (n: string) =>
    entry('Highlight', n, 'Repeated').replace('on Location', 'on page');
  const [book] = groupClippings(readMyClippingsFile(page('1') + page('2') + page('2')));
  expect(book.annotations.map((h) => h.page.from)).toEqual([1, 2]);
});
