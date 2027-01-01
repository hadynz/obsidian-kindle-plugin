import { BookMatchError } from './syncManager/matches';
import { importFiles } from './importFiles';
import type { SyncRun } from './outcomes';
import type SyncManager from './syncManager';

it('owns counts, failures and deferred review without the modal store', async () => {
  let run: SyncRun;
  const books = ['First', 'Second', 'Third'].map((title) => ({
    title,
    author: 'Author',
    id: title,
  }));
  const manager = {
    indexVault: jest.fn(),
    syncBook: jest
      .fn()
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce(Error('offline'))
      .mockRejectedValueOnce(new BookMatchError('ambiguous', [])),
  };
  await importFiles(manager as unknown as SyncManager, 'kindle-html', (current) => {
    run = current;
    return {
      bookHighlights: books.map((book) => ({ book, highlights: [{ text: 'Text', id: 'a' }] })),
      warning: 'Skipped one',
    };
  });
  expect(run.warning).toBe('Skipped one');
  expect([...run.results.values()].map((r) => r.status)).toEqual([
    'updated',
    'failed',
    'review',
  ]);
  expect(run.totals).toEqual({ syncedCount: 1, highlightsAdded: 1, highlightsSynced: 1 });
  const match = { book: books[2], highlights: [], candidates: [], folder: '/' };
  expect(run.reviewed({ match: { ...match, book: { ...books[2] } }, added: 2 })).toBe(false);
  expect(run.reviewed({ match, added: 2 })).toBe(true);
  expect(run.reviewed({ match, added: 2 })).toBe(false);
  expect(run.totals.highlightsAdded).toBe(3);
});
