import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';
import { SyncRun } from '~/sync/outcomes';

import { store } from './store';

const book = (id: number) => ({ title: 'Same title', id: String(id), author: String(id) });

it('keeps every book even when many share a title', () => {
  const run = new SyncRun('amazon', 'Books');
  ee.emit('syncSessionStart', 'amazon', run);
  for (let id = 0; id <= 100; id++) {
    const row = run.record(book(id));
    ee.emit('syncBookSuccess', row.book, [], id);
  }
  ee.emit('syncBookFailure', run.record(book(101)).book, 'Could not save note');
  ee.emit('syncSessionPartial');
  const state = get(store);
  const rows = [...state.run.results.values()];
  expect(rows).toHaveLength(102);
  expect(rows.filter((row) => row.status === 'updated')).toHaveLength(100);
  expect(state.highlightsAdded).toBe(5050);
  expect(rows[101].status).toBe('failed');
  expect(state.erroredJobs).toEqual([{ book: book(101), reason: 'Could not save note' }]);
  expect(state.syncMode).toBe('amazon');
  expect(state.syncedCount).toBe(101);
});

it('retains completed additions on cancellation and clears results for the next run', () => {
  const run = new SyncRun('my-clippings', 'Books');
  const row = run.record(book(1));
  ee.emit('syncSessionStart', 'my-clippings', run);
  ee.emit('syncBookSuccess', row.book, [], 2);
  ee.emit('syncCancelled', { totalCount: 3, syncedCount: 1 });
  expect(get(store)).toMatchObject({
    status: 'sync:cancelled',
    syncMode: 'my-clippings',
    highlightsAdded: 2,
  });
  expect(row.added).toBe(2);
  expect(run.cancelled).toBe(true);
  ee.emit('syncSessionStart', 'amazon');
  ee.emit('syncSessionSuccess', new SyncRun('amazon', 'Books'));
  expect(get(store)).toMatchObject({
    status: 'sync:complete',
    syncMode: 'amazon',
    run: undefined,
    erroredJobs: [],
  });
});

it('defers without failing the sync and only clears successful reviews', () => {
  const pending = [1, 2, 3].map((id) => ({
    book: book(id),
    highlights: [],
    candidates: [],
    folder: 'Books',
  }));
  ee.emit('syncSessionStart', 'my-clippings');
  for (const match of pending) ee.emit('syncBookReview', match);
  ee.emit('syncSessionPartial');
  expect(get(store)).toMatchObject({
    status: 'sync:complete',
    matches: pending,
    erroredJobs: [],
  });
  store.reviewed([
    { match: pending[0], added: 2 },
    { match: pending[1], added: 0, error: 'Note moved' },
  ]);
  expect(get(store)).toMatchObject({
    matches: pending.slice(1),
    highlightsAdded: 2,
    syncedCount: 1,
  });
  store.title('Review matches');
  store.dismiss();
  expect(get(store)).toMatchObject({ status: 'idle', matches: pending.slice(1) });
  expect(get(store).reviewTitle).toBeUndefined();
  ee.emit('syncSessionStart', 'my-clippings');
  ee.emit('syncBook', pending[1].book, 0);
  expect(get(store).matches).toEqual([pending[2]]);
  store.reset();
});

it.each(['logoutSuccess', 'amazonRegionChanged'] as const)(
  'drops pending Amazon data on %s',
  (event) => {
    const match = { book: book(1), highlights: [], candidates: [], folder: 'Books' };
    ee.emit('syncBookReview', match);
    ee.emit('syncBookReview', { ...match, book: { ...book(1), asin: 'B123' } });
    ee.emit(event);
    expect(get(store).matches).toEqual([match]);
    store.reset();
  }
);

it('keeps only the latest run across dismissal and updates reviews by run identity', () => {
  const previous = { book: book(1), highlights: [], folder: 'Books', candidates: [] };
  const current = { ...previous, book: book(1) };
  const run = new SyncRun('my-clippings', 'Books');
  const row = run.record(current.book);
  ee.emit('syncSessionStart', 'my-clippings', run);
  ee.emit('syncBookReview', current);
  ee.emit('syncSessionPartial');
  expect(row.status).toBe('review');
  store.reviewed([{ match: previous, added: 3 }]);
  expect(get(store).highlightsAdded).toBeUndefined();
  expect(row.status).toBe('review');
  store.dismiss();
  expect(get(store).run).toBe(run);
  store.reviewed([
    { match: current, added: 0, destination: { path: 'Books/Chosen.md', via: 'chosen' } },
  ]);
  expect(row).toMatchObject({
    status: 'unchanged',
    destination: { path: 'Books/Chosen.md', via: 'chosen' },
  });
  ee.emit('syncSessionStart', 'amazon', new SyncRun('amazon', 'Books'));
  expect(get(store).run.results.size).toBe(0);
  ee.emit('logoutSuccess');
  expect(get(store).run).toBeUndefined();
  store.reset();
});
