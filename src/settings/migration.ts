import { App, Modal, Setting, ToggleComponent } from 'obsidian';

import type FileManager from '~/fileManager';
import { Migration, Review } from '~/fileManager/migration';

import { button } from './ui';

const notes = (n: number) => String(n) + (n === 1 ? ' note' : ' notes');

export class MigrationModal extends Modal {
  private migration: Migration;
  private closed = false;

  constructor(app: App, files: FileManager, directory = '') {
    super(app);
    this.migration = new Migration(app, files, directory);
    this.modalEl.addClass('ks-migration');
  }

  onOpen(): void {
    void this.scan(false);
  }

  onClose(): void {
    this.closed = true;
    this.contentEl.empty();
  }

  private status(text: string) {
    this.contentEl.empty();
    return this.contentEl.createEl('p', { text, attr: { role: 'status' } });
  }

  private failure(error: unknown) {
    this.status(
      error instanceof Error ? error.message : 'Could not finish. Please try again.'
    );
    this.actions(false);
  }

  private actions(undo: boolean) {
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container' });
    button(actions, undo ? 'Review notes' : 'Review backups', () => void this.scan(!undo));
    button(actions, 'Close', () => this.close());
    return actions;
  }

  private async scan(undo: boolean) {
    this.titleEl.setText(undo ? 'Restore block IDs' : 'Remove Kindle block IDs');
    this.status(undo ? 'Checking backups…' : 'Checking notes and vault links…');
    try {
      const cancelled = () => this.closed;
      const rows = undo
        ? await this.migration.backups(cancelled)
        : await this.migration.review(cancelled);
      if (!this.closed) this.review(rows, undo);
    } catch (error) {
      this.failure(error);
    }
  }

  private review(rows: Review[], undo: boolean) {
    const ready = rows
      .filter((row) => !row.reason)
      .sort((a, b) => a.path.localeCompare(b.path));
    const skipped = rows.filter((row) => row.reason);
    const root = this.contentEl;
    root.empty();
    root.createEl('p', {
      text: undo
        ? 'Restore original notes from backup. Only unchanged notes in their original locations can be restored.'
        : 'Move IDs into the plugin’s tracking folder. Future syncs may append new highlights if the note has changed. Your setting for new books stays the same.',
    });
    if (!rows.length) {
      root.createEl('p', {
        text: undo
          ? 'No notes to restore.'
          : 'No Kindle notes with block IDs in your highlights folder.',
      });
    }
    const selection = new Set(ready);
    if (ready.length) {
      const header = root.createDiv({ cls: 'ks-migration-header' });
      header.createEl('strong', { text: notes(ready.length) + ' ready' });
      const list = root.createDiv({ cls: 'ks-migration-list' });
      const controls = ready.map((row) => {
        const item = new Setting(list).setName(row.path);
        if (!undo) {
          const detail = item.descEl.createEl('details');
          detail.createEl('summary', {
            text:
              String(row.count) +
              (row.count === 1 ? ' block ID' : ' block IDs') +
              ' · Preview',
          });
          detail.createSpan({ text: row.example || 'Separate line' });
          detail.createEl('del', { text: ' ^' + row.marker });
        }
        const t = new ToggleComponent(item.controlEl);
        t.toggleEl.setAttribute('aria-label', row.path);
        t.setValue(true).onChange((value) => {
          if (value) selection.add(row);
          else selection.delete(row);
          refresh();
        });
        return t;
      });
      const toggle = button(header, 'Select none', () => {
        const include = selection.size !== ready.length;
        for (const control of controls) control.setValue(include);
        selection.clear();
        if (include) for (const row of ready) selection.add(row);
        refresh();
      });
      const refresh = () => {
        toggle.setText(selection.size === ready.length ? 'Select none' : 'Select all');
        update();
      };
    }
    this.skipped(skipped);
    if (ready.length || undo) {
      const help = root.createDiv({ cls: 'setting-item-description ks-migration-help' });
      help.createSpan({
        text: undo
          ? 'Original notes are kept in '
          : 'Full copies of selected notes will be saved in ',
      });
      help.createEl('code', { text: this.migration.directory + '/' });
      help.createSpan({ text: '.' });
      if (!undo)
        help.createSpan({
          text: ' Sync the tracking folder across devices. Links outside the vault can’t be checked.',
        });
    }
    const actions = this.actions(undo);
    if (!ready.length) return;
    const apply = button(actions, '', () => void this.run([...selection], undo));
    apply.addClass('mod-cta');
    const update = () => {
      apply.disabled = selection.size === 0;
      apply.setText((undo ? 'Restore ' : 'Convert ') + notes(selection.size));
    };
    update();
  }

  private skipped(rows: Review[]) {
    if (!rows.length) return;
    const details = this.contentEl.createEl('details', { cls: 'ks-migration-skipped' });
    details.open = rows.length <= 3;
    details.createEl('summary', { text: notes(rows.length) + ' skipped' });
    const list = details.createDiv({ cls: 'ks-migration-list' });
    for (const row of rows) new Setting(list).setName(row.path).setDesc(row.reason ?? '');
  }

  private async run(rows: Review[], undo: boolean) {
    const status = this.status(undo ? 'Checking notes…' : 'Rechecking vault links…');
    try {
      const results = await this.migration.apply(
        rows,
        () => this.closed,
        (n) => {
          status.setText(
            (undo ? 'Restoring ' : 'Converting ') +
              String(n) +
              ' of ' +
              String(rows.length) +
              '…'
          );
        }
      );
      if (this.closed) return;
      const skipped = results.filter((row) => row.reason);
      this.status(
        notes(results.length - skipped.length) + (undo ? ' restored.' : ' converted.')
      );
      this.skipped(skipped);
      this.actions(undo);
    } catch (error) {
      this.failure(error);
    }
  }
}
