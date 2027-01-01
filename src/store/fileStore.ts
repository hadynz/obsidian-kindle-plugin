import { readable } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';

import { settingsStore } from './settingsStore';

type BookCoverInfo = {
  title: string;
  imageUrl?: string;
};

type FileStoreState = {
  fileCount: number;
  highlightCount: number;
  books: BookCoverInfo[];
};

const INITIAL_STATE: FileStoreState = {
  fileCount: 0,
  highlightCount: 0,
  books: [],
};

const createFileStore = () => {
  let _fileManager: FileManager;

  const initialize = (fileManager: FileManager): void => {
    _fileManager = fileManager;
  };

  const store = readable(INITIAL_STATE, (set) => {
    const updateFileCount = () => {
      try {
        // Only update if fileManager is initialized
        if (!_fileManager) {
          return;
        }

        const files = _fileManager.getKindleFiles();
        const books: BookCoverInfo[] = files
          .sort((a, b) => b.file.stat.mtime - a.file.stat.mtime)
          .slice(0, 5)
          .map((f) => ({
            title: f.frontmatter.title,
            imageUrl: f.frontmatter.bookImageUrl,
          }));
        set({
          fileCount: files.length,
          highlightCount: files.reduce(
            (total, file) => total + (Number(file.frontmatter?.highlightsCount) || 0),
            0
          ),
          books,
        });
      } catch (error) {
        console.error('Error updating file count:', error);
        // Set to initial state on error to prevent blocking
        set(INITIAL_STATE);
      }
    };

    // Refresh once after a run. Re-scanning the entire vault for every
    // book is quadratic, and subscriptions must not outlive the modal.
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(updateFileCount, 500);
    };
    let folder: string | undefined;
    const unsubscribe = settingsStore.subscribe(({ highlightsFolder }) => {
      if (folder === highlightsFolder) return;
      folder = highlightsFolder;
      updateFileCount();
    });
    timer = window.setTimeout(updateFileCount, 2000);
    ee.on('obsidianReady', refresh);
    ee.on('syncSessionSuccess', refresh);
    ee.on('syncSessionPartial', refresh);
    ee.on('matchesReviewed', refresh);
    ee.on('syncCancelled', refresh);
    ee.on('resyncComplete', refresh);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      ee.off('obsidianReady', refresh);
      ee.off('syncSessionSuccess', refresh);
      ee.off('syncSessionPartial', refresh);
      ee.off('matchesReviewed', refresh);
      ee.off('syncCancelled', refresh);
      ee.off('resyncComplete', refresh);
    };
  });

  return {
    subscribe: store.subscribe,
    initialize,
  };
};

export const fileStore = createFileStore();
