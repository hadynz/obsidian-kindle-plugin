import { get } from 'svelte/store';

import { ee } from '~/eventEmitter';

import { store } from './store';

const book = (id: number) => ({ title: 'Same title', id: String(id), author: String(id) });

it('counts changed books independently of title and caps the list without losing totals', () => {
  ee.emit('syncSessionStart', 'amazon');
  ee.emit('syncBookSuccess', book(0), [], 0);
  for (let id = 1; id <= 100; id++) ee.emit('syncBookSuccess', book(id), [], id);
  ee.emit('syncBookFailure', book(101), 'Could not save note');
  ee.emit('syncSessionPartial');
  const state = get(store);
  expect(state.updatedBookCount).toBe(100);
  expect(state.highlightsAdded).toBe(5050);
  expect(state.updatedBooks).toEqual(
    [1, 2, 3, 4, 5, 6].map((id) => ({ book: book(id), added: id }))
  );
  expect(state.erroredJobs).toEqual([{ book: book(101), reason: 'Could not save note' }]);
  expect(state.syncMode).toBe('amazon');
  expect(state.syncedCount).toBe(101);
});

it('retains completed additions on cancellation and clears results for the next run', () => {
  ee.emit('syncSessionStart', 'my-clippings');
  ee.emit('syncBookSuccess', book(1), [], 2);
  ee.emit('syncCancelled', { totalCount: 3, syncedCount: 1 });
  expect(get(store)).toMatchObject({
    status: 'sync:cancelled',
    syncMode: 'my-clippings',
    highlightsAdded: 2,
    updatedBooks: [{ book: book(1), added: 2 }],
  });
  ee.emit('syncSessionStart', 'amazon');
  ee.emit('syncSessionSuccess');
  expect(get(store)).toMatchObject({
    status: 'sync:complete',
    syncMode: 'amazon',
    updatedBookCount: 0,
    updatedBooks: [],
    erroredJobs: [],
  });
});
