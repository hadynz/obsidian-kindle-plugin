import { App, Modal, normalizePath, Notice } from 'obsidian';
import { get } from 'svelte/store';

import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

import FolderPicker from './FolderPicker.svelte';

function canChangeFolder(): boolean {
  if (!syncCancellation.isActive) return true;
  new Notice('Wait for Kindle sync to finish before changing folders.');
  return false;
}

class FolderPickerModal extends Modal {
  private picker?: FolderPicker;

  constructor(app: App, private onSelected?: (path: string) => void) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass('kp-folder-picker');
    this.titleEl.setText('Choose highlights folder');
    this.picker = new FolderPicker({
      target: this.contentEl,
      props: {
        vault: this.app.vault,
        selected: normalizePath(get(settingsStore).highlightsFolder) || '/',
        onCancel: () => this.close(),
        onSelect: (path: string) => {
          if (!canChangeFolder()) return;
          settingsStore.actions.setHighlightsFolder(path);
          this.onSelected?.(path);
          this.close();
        },
      },
    });
  }

  onClose(): void {
    this.picker?.$destroy();
  }
}

export function openFolderPicker(app: App, onSelected?: (path: string) => void): void {
  if (canChangeFolder()) new FolderPickerModal(app, onSelected).open();
}
