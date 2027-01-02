import { addIcon, editorLivePreviewField, Notice, Plugin } from 'obsidian';
import { derived, get } from 'svelte/store';

import kindleIcon from '~/assets/kindleIcon.svg';
import { ConfirmDeleteModal } from '~/components/confirmDeleteModal';
import SyncModal from '~/components/syncModal';
import { store as syncModalStore } from '~/components/syncModal/store';
import { ee } from '~/eventEmitter';
import FileManager from '~/fileManager';
import { upgradeHighlightsBase } from '~/fileManager/individual';
import { basesEnabled, setupLibrary } from '~/library';
import { metadata } from '~/metadata';
import { registerNotifications } from '~/notifications';
import { SettingsTab } from '~/settings';
import { MigrationModal } from '~/settings/migration';
import { MetadataModal } from '~/settings/pages/metadata';
import { initializeStores, settingsStore } from '~/store';
import { SyncAmazon, syncCancellation, SyncClippings, SyncManager } from '~/sync';

addIcon('kindle', kindleIcon);

const SYNC_STATUS_MESSAGES: Record<string, string> = {
  'sync:login': 'Kindle: Connecting…',
  'sync:fetching-books': 'Kindle: Loading library…',
  'sync:syncing': 'Kindle: Syncing…',
  'sync:cancelling': 'Kindle: Cancelling…',
};

export default class KindlePlugin extends Plugin {
  private fileManager!: FileManager;
  private syncManager!: SyncManager;
  private syncAmazon!: SyncAmazon;
  private syncClippings!: SyncClippings;
  private ribbonIconEl!: HTMLElement;
  private statusBarEl!: HTMLElement;
  private stopMetadata?: () => void;
  private storeUnsubscribe: (() => void) | undefined;

  public async onload(): Promise<void> {
    this.fileManager = new FileManager(
      this.app.vault,
      this.app.metadataCache,
      this.manifest.dir,
      () => basesEnabled(this.app)
    );
    this.syncManager = new SyncManager(this.fileManager, (folder) =>
      setupLibrary(this.app, folder)
    );

    await initializeStores(this, this.fileManager);
    if (syncCancellation.isClosed) return;

    // Earlier Obsidian versions do not expose Live Preview or CodeMirror 6.
    if (editorLivePreviewField && typeof this.registerEditorExtension === 'function') {
      try {
        // Bundle this module into main.js but only load it if the editor supports it.
        const { registerBlockIds } = await import(
          /* webpackMode: "eager" */ './editor/blockIds'
        );
        if (syncCancellation.isClosed) return;
        registerBlockIds(this, this.fileManager);
      } catch (error) {
        console.warn('Kindle: Live Preview block ID hiding unavailable', error);
      }
    }

    ee.on('syncSessionSuccess', ({ folder }) => {
      if (!basesEnabled(this.app)) return;
      void upgradeHighlightsBase(this.app.vault, folder).catch(() => {
        new Notice('Could not update Book highlights.base. Check the file and sync again.');
      });
    });

    this.syncAmazon = new SyncAmazon(this.syncManager);
    this.syncClippings = new SyncClippings(this.syncManager);

    this.ribbonIconEl = this.addRibbonIcon('kindle', 'Sync your Kindle highlights', () => {
      this.showSyncModal();
    });

    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.addClass('mod-clickable');
    this.statusBarEl.onClickEvent(() => {
      this.showSyncModal();
    });

    this.stopMetadata = metadata.start(
      this.app,
      this.fileManager,
      this.syncManager.catalogue,
      () => new MetadataModal(this.app).open()
    );
    this.storeUnsubscribe = derived([syncModalStore, metadata], ([state, activity]) => ({
      state,
      activity,
    })).subscribe(({ state, activity }) => {
      const isSyncing = state.status in SYNC_STATUS_MESSAGES;
      const statusMessage = SYNC_STATUS_MESSAGES[state.status];

      if (isSyncing && state.status === 'sync:syncing' && state.currentJob) {
        const progress = `${state.currentJob.index + 1}/${state.totalBooks ?? '?'}`;
        this.statusBarEl.setText(`Kindle: Syncing ${progress}`);
      } else if (statusMessage) {
        this.statusBarEl.setText(statusMessage);
      } else if (activity.completed < activity.total) {
        const label = activity.paused ? 'Metadata paused' : 'Metadata';
        this.statusBarEl.setText(
          'Kindle: ' + label + ' ' + String(activity.completed) + '/' + String(activity.total)
        );
      } else {
        this.statusBarEl?.setText('');
      }

      this.ribbonIconEl.toggleClass('kindle-ribbon-syncing', isSyncing);
    });

    this.addCommand({
      id: 'kindle-sync',
      name: 'Sync highlights',
      callback: () => {
        this.showSyncModal();
      },
    });

    this.addCommand({
      id: 'kindle-migrate-properties',
      name: 'Migrate properties to new format',
      callback: async () => {
        await this.migrateProperties();
      },
    });

    this.addCommand({
      id: 'kindle-migrate-block-ids',
      name: 'Remove or restore Kindle block IDs',
      callback: () => this.reviewBlockIds(),
    });

    this.addSettingTab(new SettingsTab(this.app, this, this.fileManager));

    registerNotifications();
    this.registerEvents();

    syncCancellation.scheduleStartup(async () => {
      if (get(settingsStore).syncOnBoot) await this.startAmazonSync();
    });
  }

  public reviewBlockIds(): void {
    new MigrationModal(this.app, this.fileManager, this.manifest.dir).open();
  }

  private registerEvents(): void {
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file) => {
        const kindleFile = this.fileManager.mapToKindleFile(file);
        if (kindleFile == null) {
          return;
        }

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Resync highlights')
            .setIcon('kindle')
            .setDisabled(kindleFile.book.asin == null)
            .onClick(async () => {
              await this.syncAmazon.resync(kindleFile);
            });
        });

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Ignore this book')
            .setIcon('eye-off')
            .onClick(() => {
              const title = kindleFile.frontmatter.title;
              const current = get(settingsStore).ignoredBooks ?? [];
              settingsStore.actions.setIgnoredBooks([...current, title]);
              new Notice('Book ignored: will be skipped on future syncs');
            });
        });

        menu.addItem((item) => {
          item
            .setTitle('Kindle: Ignore and delete this book')
            .setIcon('trash')
            .onClick(async () => {
              const title = kindleFile.frontmatter.title;
              const modal = new ConfirmDeleteModal(
                this.app,
                title,
                !!kindleFile.frontmatter.highlightLayout
              );
              const confirmed = await modal.confirm();

              if (!confirmed) {
                return;
              }

              // Add to ignore list BEFORE trash (failsafe)
              const current = get(settingsStore).ignoredBooks ?? [];
              settingsStore.actions.setIgnoredBooks([...current, title]);

              const removed = await this.app.fileManager.trashFile(kindleFile.file);
              if (!removed) {
                new Notice('Book ignored. The note could not be moved to trash.');
                return;
              }
              new Notice('Book deleted and added to ignore list');
            });
        });
      })
    );

    this.app.workspace.onLayoutReady(() => {
      ee.emit('obsidianReady');
    });
  }

  private showSyncModal(): void {
    new SyncModal(this.app, {
      manager: this.syncManager,
      onOnlineSync: (retryAsins) => {
        void this.startAmazonSync(retryAsins);
      },
      onMyClippingsSync: () => {
        void this.syncClippings.startSync();
      },
    }).show();
  }

  private async startAmazonSync(retryAsins?: string[]): Promise<void> {
    await this.syncAmazon.startSync(retryAsins);
  }

  private async migrateProperties(): Promise<void> {
    new Notice('Starting property migration...', 2000);

    try {
      const result = await this.fileManager.migrateToFlatProperties();

      if (result.migrated > 0) {
        new Notice(
          `Migration complete: ${result.migrated} file(s) migrated${
            result.failed > 0 ? `, ${result.failed} failed` : ''
          }`,
          5000
        );

        if (result.errors.length > 0) {
          console.warn('Migration errors:', result.errors);
        }
      } else if (result.failed > 0) {
        new Notice(
          `Migration failed for ${result.failed} file(s). Check console for details.`,
          5000
        );
        console.error('Migration errors:', result.errors);
      } else {
        new Notice('No files need migration. All files are already in the new format.', 3000);
      }
    } catch (error) {
      new Notice(`Migration error: ${String(error)}`, 5000);
      console.error('Migration error:', error);
    }
  }

  public onunload(): void {
    this.storeUnsubscribe?.();
    this.stopMetadata?.();
    syncCancellation.shutdown();
    this.ribbonIconEl?.removeClass('kindle-ribbon-syncing');
    this.statusBarEl?.setText('');
    ee.removeAllListeners();
  }
}
