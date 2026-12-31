import { get, writable } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type { Book, Highlight, KindleFile, SyncMode } from '~/models';
import { syncCancellation } from '~/sync/syncCancellation';
import { sourceKey } from '~/sync/syncManager/bookIndex';
import type { PendingMatch } from '~/sync/syncManager/matches';
import type { Outcome } from '~/sync/syncManager/review';
import { shortenTitle } from '~/utils';

type Job = {
  book: Book;
};

const MAX_UPDATED_BOOKS = 6;

type JobError = {
  book: Book;
  reason: string;
};

type SyncLogEntry = {
  timestamp: number;
  message: string;
  deltaMs?: number;
  indent: number;
};

const ellipsize = (value: string, maxLength = 64): string => {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
};

export type SyncModalState = {
  status:
    | 'idle'
    | 'sync:login'
    | 'sync:fetching-books'
    | 'sync:syncing'
    | 'sync:cancelling'
    | 'sync:cancelled'
    | 'sync:complete';
  syncMode?: SyncMode;
  currentJob?: { book: Book; index: number };
  syncError: string | undefined;
  jobs?: Job[] | undefined;
  matches: PendingMatch[];
  reviewTitle?: string;
  erroredJobs: JobError[];
  updatedBooks: { book: Book; added: number }[];
  updatedBookCount: number;
  importWarning?: string;
  isCancelling?: boolean;
  totalBooks?: number;
  remoteBookCount?: number;
  syncedCount?: number;
  highlightsSynced?: number;
  highlightsAdded?: number;
  syncStartedAt?: number;
  syncDurationMs?: number;
  activityLog: SyncLogEntry[];
};

const InitialState: SyncModalState = {
  status: 'idle',
  syncError: undefined,
  erroredJobs: [],
  matches: [],
  updatedBooks: [],
  updatedBookCount: 0,
  activityLog: [],
};

const createSyncModalStore = () => {
  const store = writable(InitialState);

  const addLog = (message: string) => {
    store.update((state) => {
      const timestamp = Date.now();
      const prev = state.activityLog[state.activityLog.length - 1];
      const deltaMs = prev ? timestamp - prev.timestamp : undefined;
      const indent = state.currentJob ? 1 : 0;

      const next: SyncLogEntry[] = [
        ...state.activityLog,
        {
          timestamp,
          message,
          deltaMs,
          indent,
        },
      ];
      const MAX_ENTRIES = 250;
      return {
        ...state,
        activityLog: next.length > MAX_ENTRIES ? next.slice(next.length - MAX_ENTRIES) : next,
      };
    });
  };

  const addRootLog = (message: string) => {
    store.update((state) => {
      const timestamp = Date.now();
      const prev = state.activityLog[state.activityLog.length - 1];
      const deltaMs = prev ? timestamp - prev.timestamp : undefined;

      const next: SyncLogEntry[] = [
        ...state.activityLog,
        {
          timestamp,
          message,
          deltaMs,
          indent: 0,
        },
      ];
      const MAX_ENTRIES = 250;
      return {
        ...state,
        activityLog: next.length > MAX_ENTRIES ? next.slice(next.length - MAX_ENTRIES) : next,
      };
    });
  };

  const syncing = (status: SyncModalState['status']) => {
    store.update((state) => ({ ...state, status }));
  };

  const clearAmazonReviews = () => {
    store.update((state) => ({
      ...state,
      matches: state.matches.filter((m) => !m.book.asin),
      reviewTitle: undefined,
    }));
  };
  ee.on('logoutSuccess', clearAmazonReviews);
  ee.on('amazonRegionChanged', clearAmazonReviews);

  ee.on('startLogin', () => {
    syncing('sync:login');
    addRootLog('Logging in…');
  });

  ee.on('loginComplete', (success: boolean) => {
    if (!success) syncing('idle');
    addRootLog(success ? 'Login successful' : 'Login cancelled');
  });

  ee.on('fetchingBooks', () => {
    syncing('sync:fetching-books');
  });

  ee.on('fetchingBooksSuccess', (booksToSync: Book[], remoteBooks: Book[]) => {
    addRootLog(
      booksToSync.length > 0
        ? `Will sync ${booksToSync.length} book${booksToSync.length === 1 ? '' : 's'}`
        : 'All books are up to date'
    );
    store.update((state) => ({
      ...state,
      status: 'sync:fetching-books',
      jobs: booksToSync.map((book) => ({ book, status: 'idle' })),
      totalBooks: booksToSync.length,
      remoteBookCount: remoteBooks.length,
    }));
  });

  ee.on('syncSessionStart', (mode: SyncMode) => {
    store.set({
      ...InitialState,
      status: 'sync:syncing',
      matches: get(store).matches,
      syncMode: mode,
      syncStartedAt: Date.now(),
    });
  });

  ee.on('syncBook', (book: Book, index: number) => {
    const title = ellipsize(shortenTitle(book.title));
    addRootLog(`Opening "${title}"`);
    store.update((state) => ({
      ...state,
      status: 'sync:syncing',
      currentJob: { book, index },
      matches: state.matches.filter((m) => sourceKey(m.book) !== sourceKey(book)),
      totalBooks: syncCancellation.totalCount,
    }));
  });

  ee.on('resyncBook', (file: KindleFile) => {
    store.set({
      ...InitialState,
      status: 'sync:syncing',
      syncMode: 'amazon',
      matches: get(store).matches,
      currentJob: { book: file.book, index: 0 },
    });
  });

  const finish = (message: string, importWarning?: string) => {
    addRootLog(message);
    store.update((state) => ({
      ...state,
      status: 'sync:complete',
      jobs: undefined,
      currentJob: undefined,
      importWarning,
      syncDurationMs: state.syncStartedAt ? Date.now() - state.syncStartedAt : undefined,
    }));
  };
  ee.on('syncSessionSuccess', () => finish('Sync complete'));
  ee.on('syncSessionPartial', (warning) =>
    finish(
      warning || get(store).erroredJobs.length
        ? 'Sync finished with errors'
        : 'Books waiting for review',
      warning
    )
  );
  ee.on('syncBookReview', (match) => {
    addRootLog(`Possible match for "${match.book.title}" — waiting for review`);
    store.update((state) => ({ ...state, matches: [...state.matches, match] }));
  });

  ee.on('resyncComplete', () => syncing('idle'));

  ee.on('syncSessionFailure', (message: string) => {
    addRootLog(`Sync failed: ${message}`);
    store.update((state) => ({
      ...state,
      status: 'idle',
      syncError: message,
      syncDurationMs: state.syncStartedAt ? Date.now() - state.syncStartedAt : undefined,
    }));
  });

  ee.on('resyncFailure', (file: KindleFile, message: string) => {
    store.update((state) => ({
      ...state,
      status: 'idle',
      erroredJobs: [{ book: file.book, reason: message }],
    }));
  });

  ee.on('syncBookFailure', (book: Book, message: string) => {
    addRootLog(`Error syncing "${book.title}": ${message}`);
    store.update((state) => ({
      ...state,
      erroredJobs: [...state.erroredJobs, { book, reason: message }],
    }));
  });

  ee.on('syncBookSuccess', (book: Book, highlights: Highlight[], added: number) => {
    store.update((state) => ({
      ...state,
      updatedBooks:
        added > 0 && state.updatedBooks.length < MAX_UPDATED_BOOKS
          ? [...state.updatedBooks, { book, added }]
          : state.updatedBooks,
      updatedBookCount: state.updatedBookCount + (added > 0 ? 1 : 0),
      syncedCount: (state.syncedCount ?? 0) + 1,
      highlightsAdded: (state.highlightsAdded ?? 0) + added,
      highlightsSynced: (state.highlightsSynced ?? 0) + highlights.length,
    }));
  });

  ee.on('syncCancelRequested', () => {
    addRootLog('Cancel requested — finishing current step…');
    store.update((state) => ({
      ...state,
      isCancelling: true,
      status: 'sync:cancelling',
    }));
  });

  ee.on('syncCancelled', (summary) => {
    addRootLog('Sync cancelled');
    store.update((state) => ({
      ...state,
      status: 'sync:cancelled',
      jobs: undefined,
      currentJob: undefined,
      isCancelling: false,
      syncedCount: summary.syncedCount,
      totalBooks: summary.totalCount,
      syncDurationMs: state.syncStartedAt ? Date.now() - state.syncStartedAt : undefined,
    }));
  });

  ee.on('syncLog', (message: string) => {
    addLog(message);
  });

  function reviewed(results: Outcome[]) {
    for (const { match, added, error } of results) {
      if (error) {
        addRootLog(error);
        continue;
      }
      store.update((state) => ({
        ...state,
        matches: state.matches.filter((m) => m !== match),
      }));
      if (get(store).status === 'sync:complete')
        ee.emit('syncBookSuccess', match.book, match.highlights, added);
      addRootLog(`Reviewed "${match.book.title}" · ${added} added`);
    }
    ee.emit('matchesReviewed');
  }
  return {
    ...store,
    reviewed,
    title: (reviewTitle?: string) => store.update((state) => ({ ...state, reviewTitle })),
    dismiss: () => store.update(({ matches }) => ({ ...InitialState, matches })),
    reset: () => store.set(InitialState),
  };
};

export const store = createSyncModalStore();
