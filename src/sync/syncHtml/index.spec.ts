/** @jest-environment jsdom */
import { get } from 'svelte/store';

import { store } from '~/components/syncModal/store';
import { settingsStore } from '~/store';

import { syncCancellation } from '../syncCancellation';
import type SyncManager from '../syncManager';
import { BookMatchError } from '../syncManager/matches';

import { importHtml } from './index';
import { parseNotebook } from './parseNotebook';

const row = (heading: string, text: string) =>
  `<div class="noteHeading">${heading}</div><div class="noteText">${text}</div>`;
const book = (rows: string, author = 'A. Writer', title = 'Example') =>
  `<div class="bookTitle">${title}</div><div class="authors">${author}</div>${rows}`;
const passage = (at: number) => row(`Highlight - Chapter 1 > Location ${at}`, `Line ${at}`);

function file(html: string, name = 'book.html'): File {
  // jsdom File does not implement Blob.text().
  return Object.assign(new File([html], name), { text: jest.fn().mockResolvedValue(html) });
}

it('parses a Kindle export without carrying over HTML, scripts or styles', () => {
  const entry = parseNotebook(
    book(
      row(
        'Highlight(<span class="highlight_blue">blue</span>) - Chapter 2 &gt; Page xiv · Location 1,230 – 1,235',
        ' One &amp; <b>two</b><br>三<script>alert(1)</script><style>.secret{}</style><img src="/private">'
      ) + row('Note - Location 1232', 'My <i>note</i>'),
      'Jane &amp; John',
      'Example\n Book'
    )
  );
  expect(entry.book).toMatchObject({ title: 'Example Book', author: 'Jane & John' });
  expect(entry.highlights).toMatchObject([
    {
      text: 'One & two\n三',
      page: 'xiv',
      location: '1230-1235',
      color: 'blue',
      note: 'My note',
    },
  ]);
});

it('parses localized German notebook headings, colors, pages and locations', () => {
  const entry = parseNotebook(
    book(
      row(
        'Markierung(<span class="annotation_yellow">Gelb</span>) - Seite 100 · Position 1195',
        'Erster Text'
      ) +
        row('Notiz - Seite 100 · Position 1195', 'Meine Notiz') +
        row(
          'Markierung(<span class="annotation_pink">Rosa</span>) - Seite 101 · Position 1200',
          'Zweiter Text'
        ) +
        row(
          'Markierung(<span class="annotation_blue">Blau</span>) - Seite 102 · Position 1205',
          'Dritter Text'
        ) +
        row(
          'Markierung(<span class="annotation_orange">Orange</span>) - Seite 103 · Position 1210',
          'Vierter Text'
        )
    )
  );
  expect(entry.highlights).toMatchObject([
    {
      text: 'Erster Text',
      page: '100',
      location: '1195',
      color: 'yellow',
      note: 'Meine Notiz',
    },
    { text: 'Zweiter Text', page: '101', location: '1200', color: 'pink' },
    { text: 'Dritter Text', page: '102', location: '1205', color: 'blue' },
    { text: 'Vierter Text', page: '103', location: '1210', color: 'orange' },
  ]);
});

it('keeps an English note attached when a chapter looks like a German location', () => {
  const entry = parseNotebook(
    book(
      row('Highlight (Yellow) - Position 7 &gt; Page 10', 'Passage') +
        row('Note - Page 10', 'Comment')
    )
  );

  expect(entry.highlights).toMatchObject([
    { text: 'Passage', page: '10', location: undefined, note: 'Comment' },
  ]);
});

it('keeps page-only, first and unrelated notes without inventing locations', () => {
  const entry = parseNotebook(
    book(
      row('Note - Page 5', 'First') +
        row('Highlight (Pink) - Chapter 1 &gt; Page 7', 'Page only') +
        row('Note - Page 7', 'Attached') +
        row('Note - Page 7', 'Also here') +
        passage(19) +
        row('Note - Location 20', 'Elsewhere') +
        passage(23) +
        '<div class="sectionHeading">Chapter 2</div>' +
        row('Note - Location 23', 'New section'),
      ''
    )
  );
  expect(entry.highlights).toMatchObject([
    { text: '', note: 'First', page: '5' },
    { text: 'Page only', note: 'Attached', page: '7', location: undefined, color: 'pink' },
    { text: '', note: 'Also here' },
    { text: 'Line 19' },
    { text: '', note: 'Elsewhere', location: '20' },
    { text: 'Line 23' },
    { text: '', note: 'New section' },
  ]);
});

it.each([
  '<html>Not a Kindle export</html>',
  book(''),
  book(passage(1)) + book(passage(2)),
  book(passage(1) + '<div class="noteHeading">Note - Page 3</div>'),
  book('<div class="noteText">Orphan</div>' + passage(1)),
  book('<div class="noteHeading">Note</div>' + passage(1)),
  book(row('Unknown', 'Text')),
  book(row('Highlight - Page 4', '<br>')),
])('rejects malformed export %# before writing its book', (html) => {
  expect(() => parseNotebook(html)).toThrow();
});

const manager = { indexVault: jest.fn(), syncBook: jest.fn() };
const run = (files: File[]) => importHtml(manager as unknown as SyncManager, files);
beforeEach(() => {
  jest.clearAllMocks();
  manager.syncBook.mockResolvedValue(1);
});

it('combines overlapping exports, orders locations and keeps different authors apart', async () => {
  const one = file(book(passage(20) + passage(20)));
  const two = file(book(passage(2) + passage(20) + row('Note - Location 20', 'Personal')));
  await run([one, two, two, file(book(passage(3), 'Other'))]);
  expect(manager.indexVault).toHaveBeenCalledTimes(1);
  expect(manager.syncBook).toHaveBeenCalledTimes(2);
  expect((manager.syncBook.mock.calls as unknown[][])[0][1]).toMatchObject([
    { text: 'Line 2' },
    { text: 'Line 20', note: 'Personal' },
    { text: 'Line 20' },
  ]);
  expect(get(store).run.mode).toBe('kindle-html');
  expect(get(store).run.results.size).toBe(2);
});

it('reports bad files, respects ignores and finishes the other books without saving paths', async () => {
  const before = get(settingsStore);
  const prior = before.lastSyncDate;
  const remembered = before.clippingsFile;
  settingsStore.actions.setIgnoredBooks(['Skip']);
  try {
    await run([
      file('Not a book', 'broken.html'),
      file(book(passage(2))),
      file(book(passage(1), 'Other', 'Skip this')),
    ]);
    const state = get(store);
    expect(state.status).toBe('sync:complete');
    expect(state.importWarning).toContain('broken.html');
    expect([...state.run.results.values()]).toMatchObject([
      { status: 'updated' },
      { status: 'ignored' },
    ]);
    expect(manager.syncBook).toHaveBeenCalledTimes(1);
    expect(get(settingsStore).lastSyncDate).toBe(prior);
    expect(get(settingsStore).clippingsFile).toBe(remembered);
    expect(get(settingsStore).lastSyncMode).toBe('kindle-html');
  } finally {
    settingsStore.actions.setIgnoredBooks([]);
  }
});

it('reports an unreadable selection without creating any notes', async () => {
  const missing = file('', 'missing.html');
  missing.text = () => Promise.reject(new Error('Unreadable file'));
  await run([missing, file('<html></html>', 'empty.html')]);
  expect(get(store).importWarning).toContain(
    '2 unreadable HTML files (missing.html, empty.html)'
  );
  expect(manager.syncBook).not.toHaveBeenCalled();
  expect(syncCancellation.isActive).toBe(false);
});

it('retains the source for a possible match and continues after a failed write', async () => {
  manager.syncBook
    .mockRejectedValueOnce(new Error('Write failed'))
    .mockRejectedValueOnce(new BookMatchError('ambiguous', []));
  await run(['A', 'B', 'C'].map((name) => file(book(passage(7), 'Author', name))));
  expect([...get(store).run.results.values()]).toMatchObject([
    { status: 'failed' },
    { status: 'review' },
    { status: 'updated' },
  ]);
  expect(get(store).matches).toMatchObject([{ mode: 'kindle-html' }]);
});

it('does not start on picker cancellation or write after cancelling during a read', async () => {
  const before = get(store).run;
  await run([]);
  expect(get(store).run).toBe(before);
  const first = file(book(passage(3)));
  const next = file(book(passage(4)));
  const readNext = jest.spyOn(next, 'text');
  first.text = () => {
    syncCancellation.cancel();
    return Promise.resolve(book(passage(3)));
  };
  await run([first, next]);
  expect(get(store).status).toBe('sync:cancelled');
  expect(readNext).not.toHaveBeenCalled();
  expect(manager.indexVault).not.toHaveBeenCalled();
  expect(syncCancellation.isActive).toBe(false);
});
