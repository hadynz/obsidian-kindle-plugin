import { App, Modal, Notice, setIcon } from 'obsidian';
import { get } from 'svelte/store';

import type { SyncMode } from '~/models';
import { importHtml } from '~/sync/syncHtml';
import type SyncManager from '~/sync/syncManager';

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
  manager: SyncManager;
  onOnlineSync: (retryAsins?: string[]) => void;
  onMyClippingsSync: () => void;
};

export default class SyncModal extends Modal {
  private modalContent: SyncModalContent;
  private unsubscribe: (() => void) | undefined;

  constructor(app: App, private props: SyncModalProps) {
    super(app);
  }

  private chooseHtml(): void {
    const input = createEl('input', { type: 'file' });
    input.accept = '.html,.htm';
    input.multiple = true;
    input.onchange = () => {
      void importHtml(this.props.manager, Array.from(input.files ?? []));
    };
    input.click();
  }

  public show(): void {
    this.modalEl.addClass('kp-shelf-modal');
    this.modalContent = new SyncModalContent({
      target: this.contentEl,
      props: {
        app: this.app,
        manager: this.props.manager,
        onRetry: () => {
          const { syncMode, erroredJobs, run } = get(store);
          if (syncMode === 'kindle-html') this.chooseHtml();
          else if (syncMode === 'my-clippings') this.props.onMyClippingsSync();
          else if (run?.warning) this.props.onOnlineSync();
          else
            this.props.onOnlineSync(
              erroredJobs.flatMap(({ book }) => (book.asin ? [book.asin] : []))
            );
        },
        onDone: store.dismiss,
        onBackground: () => this.close(),
        openNote: (path: string) => {
          const note = this.app.vault.getFileByPath(path);
          if (!note) {
            new Notice('This note has moved or is no longer available.');
            return;
          }
          void this.app.workspace
            .getLeaf(false)
            .openFile(note)
            .then(
              () => this.close(),
              () => {
                new Notice('Could not open this note.');
              }
            );
        },
        onClick: (mode: SyncMode) => {
          if (mode === 'amazon') {
            this.props.onOnlineSync();
          } else if (mode === 'kindle-html') {
            this.chooseHtml();
          } else {
            this.props.onMyClippingsSync();
          }
        },
      },
    });

    this.unsubscribe = store.subscribe((state) => {
      const title =
        state.reviewTitle ??
        (state.status === 'sync:complete' && (state.erroredJobs.length || state.importWarning)
          ? 'Sync finished with errors'
          : SyncModalTitle[state.status]);
      if (this.titleEl.textContent === title) return;
      this.titleEl.empty();
      if (state.status === 'idle' && !state.reviewTitle)
        setIcon(this.titleEl.createSpan(), 'book-open');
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
      store.dismiss();
    }
  }
}
