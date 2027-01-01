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

it('separates same-title books before deduplicating, pairing notes and handling page-only rows', () => {
  const home = (author: string, type: string, location: string, text: string) =>
    entry(type, location, text).replace('Example (Person)', 'Home (' + author + ')');
  const clips = ['Ada Smith', 'Sam Jones']
    .map(
      (author) =>
        home(author, 'Highlight', '10-15', 'Identical text') +
        home(author, 'Note', '11', author + ' note') +
        home(author, 'Note', '22', 'Shared memo') +
        home(author, 'Highlight', '30', 'Same page').replace('on Location', 'on page')
    )
    .join('');
  const books = groupClippings(readMyClippingsFile(clips));
  expect(books).toHaveLength(2);
  for (const [i, author] of ['Ada Smith', 'Sam Jones'].entries()) {
    expect(books[i]).toMatchObject({
      title: 'Home',
      author,
      annotations: [
        { content: 'Identical text', note: author + ' note' },
        { content: '', note: 'Shared memo' },
        { content: 'Same page' },
      ],
    });
  }
});

it('groups simple surname-first credits with the same author', () => {
  const clips =
    entry('Highlight', '2-4', 'A').replace('(Person)', '(Ada Smith)') +
    entry('Note', '3', 'Memo').replace('(Person)', '(Smith, Ada)');
  expect(groupClippings(readMyClippingsFile(clips))).toMatchObject([
    { author: 'Ada Smith', annotations: [{ content: 'A', note: 'Memo' }] },
  ]);
});

it('pairs out-of-order and touching ranges only when one passage covers a position', () => {
  const input =
    entry('Note', '9', 'Shared') +
    entry('Highlight', '9-11', 'Second') +
    entry('Highlight', '3-9', 'First') +
    entry('Note', '11', 'Later') +
    entry('Note', '3', 'Earlier');
  expect(groupClippings(readMyClippingsFile(input))[0].annotations).toMatchObject([
    { content: 'Second', note: 'Later' },
    { content: 'First', note: 'Earlier' },
    { content: '', note: 'Shared' },
  ]);
});

it('keeps the latest overlapping text edit without merging distinct passages at the same location', () => {
  const input =
    entry('Highlight', '3', 'Old text') +
    entry('Highlight', '3', 'Old text extended') +
    entry('Highlight', '3', 'Another');
  expect(
    groupClippings(readMyClippingsFile(input))[0].annotations.map((a) => a.content)
  ).toEqual(['Old text extended', 'Another']);
});

it('does not let an inverted range interfere with a later valid note', () => {
  const rows = readMyClippingsFile(
    entry('Highlight', '9-11', 'Bad') +
      entry('Highlight', '20-22', 'Good') +
      entry('Note', '5', 'Memo') +
      entry('Note', '20', 'Valid')
  );
  rows[0].location.to = 3;
  expect(groupClippings(rows)[0].annotations).toContainEqual(
    expect.objectContaining({ content: 'Good', note: 'Valid' })
  );
});
