import { Modal, Setting } from 'obsidian';
import { get } from 'svelte/store';

import { settingsStore } from '~/store';
import { syncCancellation } from '~/sync/syncCancellation';

import { button } from './ui';

export class BookMatchesModal extends Modal {
  onOpen(): void {
    this.titleEl.setText('Book matches');
    this.contentEl.empty();
    this.contentEl.createEl('p', {
      text: 'Forget a choice to let sync check for matches again. This leaves your notes untouched.',
    });
    const rules = get(settingsStore).bookMatches;
    if (!rules.length) this.contentEl.createEl('p', { text: 'No saved matches.' });
    for (const rule of rules) {
      new Setting(this.contentEl)
        .setName(rule.title)
        .setDesc(
          [rule.author, (rule.separate ? 'Kept separate in ' : 'Linked to ') + rule.path]
            .filter(Boolean)
            .join(' · ')
        )
        .addButton((b) =>
          b
            .setButtonText('Forget')
            .setDisabled(syncCancellation.isActive)
            .onClick(() => {
              settingsStore.actions.setBookMatch(rule, true);
              this.onOpen();
            })
        );
    }
    button(this.contentEl.createDiv({ cls: 'modal-button-container' }), 'Done', () =>
      this.close()
    );
  }
}
