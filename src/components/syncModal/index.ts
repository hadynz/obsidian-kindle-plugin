import { App, Modal, setIcon } from 'obsidian';
import { get } from 'svelte/store';

import type { SyncMode } from '~/models';

import { store, SyncModalState } from './store';
import SyncModalContent from './SyncModalContent.svelte';

const SyncModalTitle: Record<SyncModalState['status'], string> = {
  idle: 'Kindle Highlights',
  'sync:login': 'Kindle sync',
  'sync:fetching-books': 'Kindle sync',
  'sync:syncing': 'Kindle sync',
  'sync:cancelling': 'Cancelling sync...',
  'sync:cancelled': 'Sync cancelled',
  'sync:complete': 'Sync complete',
};

type SyncModalProps = {
  onOnlineSync: (retryAsins?: string[]) => void;
  onMyClippingsSync: () => void;
};

export default class SyncModal extends Modal {
  private modalContent: SyncModalContent;
  private unsubscribe: (() => void) | undefined;

  constructor(app: App, private props: SyncModalProps) {
    super(app);
  }

  public show(): void {
    this.modalEl.addClass('kp-shelf-modal');
    this.modalContent = new SyncModalContent({
      target: this.contentEl,
      props: {
        app: this.app,
        onRetry: () => {
          const { syncMode, erroredJobs } = get(store);
          if (syncMode === 'my-clippings') this.props.onMyClippingsSync();
          else this.props.onOnlineSync(erroredJobs.map(({ book }) => book.asin));
        },
        onDone: store.reset,
        onClick: (mode: SyncMode) => {
          if (mode === 'amazon') {
            this.props.onOnlineSync();
          } else {
            this.props.onMyClippingsSync();
          }
        },
      },
    });

    this.unsubscribe = store.subscribe((state) => {
      const title =
        state.status === 'sync:complete' && (state.erroredJobs.length || state.importWarning)
          ? 'Sync finished with errors'
          : SyncModalTitle[state.status];
      if (this.titleEl.textContent === title) return;
      this.titleEl.empty();
      if (state.status === 'idle') setIcon(this.titleEl.createSpan(), 'book-open');
      this.titleEl.createSpan({ text: title });
    });

    this.open();
  }

  onClose(): void {
    super.onClose();
    this.unsubscribe?.();
    this.modalContent.$destroy();
    const { status } = get(store);
    if (status === 'idle' || status === 'sync:complete' || status === 'sync:cancelled') {
      store.reset();
    }
  }
}
