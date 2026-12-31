import EventEmitter from 'events';
import type TypedEmitter from 'typed-emitter';

import type { Book, Highlight, KindleFile, SyncMode } from '~/models';
import type { SyncRun } from '~/sync/outcomes';
import type { PendingMatch } from '~/sync/syncManager/matches';

interface MessageEvents {
  obsidianReady: () => void;
  startLogin: () => void;
  loginComplete: (success: boolean) => void;
  startLogout: () => void;
  logoutSuccess: () => void;
  amazonRegionChanged: () => void;
  logoutFailure: () => void;
  fetchingBooks: () => void;
  fetchingBooksSuccess: (booksToSync: Book[], remoteBooks: Book[]) => void;
  syncSessionStart: (mode: SyncMode, run?: SyncRun) => void;
  syncSessionSuccess: (scope?: 'retry') => void;
  syncSessionPartial: (warning?: string) => void;
  syncSessionFailure: (message: string) => void;
  syncBook: (book: Book, index: number) => void;
  syncBookSuccess: (book: Book, highlights: Highlight[], added: number) => void;
  matchesReviewed: () => void;
  syncBookReview: (match: PendingMatch) => void;
  syncBookFailure: (book: Book, message: string) => void;
  resyncBook: (file: KindleFile) => void;
  resyncComplete: (file: KindleFile, diffCount: number) => void;
  resyncFailure: (file: KindleFile, message: string) => void;
  syncCancelRequested: () => void;
  syncCancelled: (summary: { syncedCount: number; totalCount: number }) => void;
  syncLog: (message: string) => void;
}

export const ee = new EventEmitter() as TypedEmitter<MessageEvents>;
