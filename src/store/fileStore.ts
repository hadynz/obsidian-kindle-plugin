import _ from 'lodash';
import { readable } from 'svelte/store';

import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';

type BookCoverInfo = {
  title: string;
  author: string;
  imageUrl: string;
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
          .filter((f) => f.frontmatter?.bookImageUrl)
          .map((f) => ({
            title: f.frontmatter.title,
            author: f.frontmatter.author,
            imageUrl: f.frontmatter.bookImageUrl,
          }));
        set({
          fileCount: files.length,
          highlightCount: _.sumBy(files, (file) => file.frontmatter?.highlightsCount || 0),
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
    const initial = window.setTimeout(updateFileCount, 0);
    timer = window.setTimeout(updateFileCount, 2000);
    ee.on('obsidianReady', refresh);
    ee.on('syncSessionSuccess', refresh);
    ee.on('syncSessionPartial', refresh);
    ee.on('syncCancelled', refresh);
    ee.on('resyncComplete', refresh);
    return () => {
      window.clearTimeout(initial);
      window.clearTimeout(timer);
      ee.off('obsidianReady', refresh);
      ee.off('syncSessionSuccess', refresh);
      ee.off('syncSessionPartial', refresh);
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
