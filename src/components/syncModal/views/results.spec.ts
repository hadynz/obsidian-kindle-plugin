import { SyncRun } from '~/sync/outcomes';

import { explain, missingHint, search, summarise } from './results';

const book = (id: number) => ({
  title: 'Solitude',
  author: 'García Márquez',
  id: String(id),
  asin: `EDITION-${id}`,
});

it('searches the complete run independently of log size, display limits and accents', () => {
  const run = new SyncRun('amazon', 'Books');
  for (let i = 1; i <= 301; i++) {
    const row = run.record(book(i));
    run.success(row.book, 4, i === 301 ? 1 : 0, {
      path: `Books/Volume ${i}.md`,
      via: 'asin',
    });
  }
  const { rows, groups, title } = summarise(run);
  expect(groups.map((g) => [g.status, g.rows.length])).toEqual([
    ['updated', 1],
    ['unchanged', 300],
  ]);
  expect(title).toBe('1 highlight added');
  expect(search(rows, ' garcia marquez ')).toHaveLength(301);
  expect(search(rows, 'edition-301')).toEqual([rows[300]]);
  expect(search(rows, 'VOLUME 301')).toEqual([rows[300]]);
  expect(search(groups[1].rows, 'edition-301')).toHaveLength(0);
});

it('reports a successful repair even when no highlights were added', () => {
  const run = new SyncRun('amazon', 'Books');
  const row = run.record(book(1));
  row.repaired = true;
  run.success(row.book, 3, 0);
  expect(summarise(run)).toMatchObject({ title: '1 note repaired', added: 0 });
  expect(explain(row, run)).toContain('Repaired');
});

it('preserves additions before an interruption and explains unfinished books', () => {
  const run = new SyncRun('my-clippings', 'Books');
  run.success(run.record(book(1)).book, 3, 2);
  const row = run.record(book(2));
  run.cancelled = true;
  expect(summarise(run)).toMatchObject({ title: 'Sync cancelled', added: 2 });
  expect(explain(row, run)).toContain('cancelled');
  run.cancelled = false;
  run.error = 'Interrupted';
  expect(summarise(run)).toMatchObject({ title: 'Sync stopped', warning: true });
  expect(explain(row, run)).toContain('stopped');
  expect(missingHint(run)).toContain('stopped');
});

it('distinguishes a skipped download from an empty notebook and an unreadable passage', () => {
  const run = new SyncRun('amazon', 'Books');
  const row = run.record(book(1));
  row.status = 'unchanged';
  row.reason = 'Skipped the download';
  expect(explain(row, run)).toBe(row.reason);
  expect(row.found).toBeUndefined();
  run.success(row.book, 0, 0);
  expect(explain(row, run)).toContain('returned no highlights');
  expect(summarise(run).title).toBe('All up to date');
  row.unavailable = 1;
  expect(explain(row, run)).toContain('readable');
  expect(summarise(run)).toMatchObject({
    title: 'No highlights added',
    warning: true,
    unavailable: 1,
  });
});

it('gives missing-book guidance specific to the source and scope', () => {
  expect(missingHint(new SyncRun('amazon', 'Books'))).toContain('region');
  expect(missingHint(new SyncRun('amazon', 'Books', 'amazon.com', true))).toContain('retry');
  expect(missingHint(new SyncRun('my-clippings', 'Books'))).toContain('My Clippings.txt');
});

it('reports a new library note even when no highlights were added', () => {
  const run = new SyncRun('amazon', 'Books');
  const row = run.record(book(1));
  row.destination = { via: 'created', path: 'Books/Test.md' };
  run.saved(row.book, [], 0);
  expect(row.status).toBe('updated');
  expect(summarise(run)).toMatchObject({
    added: 0,
    emptyNotes: 1,
    title: '1 book note created',
  });
  expect(explain(row, run)).toContain('without highlights');
});
