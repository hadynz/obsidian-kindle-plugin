import {
  App,
  normalizePath,
  Notice,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
} from 'obsidian';
import { get } from 'svelte/store';

import type KindlePlugin from '~/.';
import { AmazonRegions, orderedAmazonRegions } from '~/amazonRegion';
import { openFolderPicker } from '~/components/folderPicker';
import { isVaultFolder } from '~/components/folderPicker/folders';
import { ee } from '~/eventEmitter';
import type FileManager from '~/fileManager';
import type { AmazonAccountRegion } from '~/models';
import { getRenderers } from '~/rendering';
import type { Appearance } from '~/rendering/appearance';
import { clearSessionData } from '~/scraper';
import { settingsStore } from '~/store';
import type { TemplateKey } from '~/store/settingsStore';
import { syncCancellation } from '~/sync/syncCancellation';

import { labels, TemplateEditor } from './editor';
import { Preview, samples } from './preview';
import { AboutModal, button, heading, IgnoredModal } from './ui';

const tabs = ['Library', 'Sync', 'Notes', 'Templates'] as const;
type Panel = (typeof tabs)[number];
const actions = settingsStore.actions;

export class SettingsTab extends PluginSettingTab {
  private panel: Panel = 'Library';
  private version: string;
  private editor = new TemplateEditor();
  private preview: Preview;
  private host: HTMLElement;
  private controls: HTMLElement;
  private sample: HTMLElement;
  private filename?: HTMLElement;
  private original?: HTMLElement;
  private expanded = false;

  constructor(app: App, plugin: KindlePlugin, private fileManager: FileManager) {
    super(app, plugin);
    this.version = plugin.manifest.version;
    this.preview = new Preview(app);
  }

  hide(): void {
    this.preview.clear();
  }

  // The preview and the four panels share a draft. Mount them as a single
  // searchable setting to keep edits and the preview together.
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: 'Library, sync, notes and templates',
        aliases: [
          ...tabs,
          'Highlights folder',
          'Filename',
          'Ignored books',
          'Remove text in parentheses',
          'Amazon region',
          'Sync on startup',
          'Download book details',
          'My Clippings',
          'Remember the last file',
          'Highlight style',
          'Personal notes',
          'Link to Kindle locations',
          'Hide block IDs in Live Preview',
          'Restore Chinese line breaks',
          'Include book details',
        ],
        render: (setting) => {
          const host = setting.settingEl;
          host.addClass('ks-studio-host');
          host.parentElement?.addClass('ks-studio-group');
          this.renderStudio(host);
          return () => {
            host.parentElement?.removeClass('ks-studio-group');
            if (this.host === host) this.hide();
          };
        },
      },
    ];
  }

  // Compatibility entry point for Obsidian before searchable settings.
  display(): void {
    this.renderStudio(this.containerEl);
  }

  private renderStudio(host = this.host): void {
    this.hide();
    this.host = host;
    host.empty();
    const root = host.createDiv({ cls: 'ks-studio' });
    const nav = root.createEl('nav', {
      cls: 'ks-nav',
      attr: { 'aria-labelledby': 'ks-nav-label' },
    });
    // Obsidian turns aria-label on the navigation bar into a tooltip over every tab.
    nav.createSpan({
      text: 'Kindle Highlights settings',
      attr: { id: 'ks-nav-label', hidden: '' },
    });
    const icons = ['library', 'refresh-cw', 'notebook-pen', 'code'];
    tabs.forEach((tab, i) => {
      const item = button(nav, tab, () => this.show(tab), icons[i]);
      item.dataset.tab = tab;
      item.setAttribute('aria-pressed', String(tab === this.panel));
    });
    const body = root.createDiv({ cls: 'ks-body' });
    this.controls = body.createDiv({ cls: 'ks-controls' });
    this.sample = body.createDiv({ cls: 'ks-preview' });
    this.original = this.filename = undefined;
    if (this.panel === 'Library') this.library();
    if (this.panel === 'Sync') this.sync();
    if (this.panel === 'Notes') this.notes();
    if (this.panel === 'Templates')
      this.editor.display(
        this.controls,
        () => this.renderStudio(),
        () => this.refresh(),
        (key) => this.useSimple(key)
      );
    const footer = root.createDiv({ cls: 'ks-footer' });
    button(
      footer,
      'About Kindle Highlights',
      () => new AboutModal(this.app, this.version).open(),
      'info'
    );
    footer.createEl('small', { text: 'v' + this.version });
    this.refresh();
  }

  private show(tab: Panel): void {
    this.panel = tab;
    this.renderStudio();
    this.host
      .querySelector<HTMLButtonElement>('.ks-nav [aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }

  private refresh(): void {
    const state = get(settingsStore);
    const editing = this.panel === 'Templates';
    const problem = this.preview.display(
      this.sample,
      editing ? this.editor.preview(state) : state,
      () => this.refresh(),
      editing ? this.editor.key : undefined
    );
    if (editing) this.editor.validate(problem);
    if (this.original && this.filename) {
      const { book, metadata } = this.preview.entry;
      this.original.setText(book.title);
      this.filename.setText(
        problem ||
          getRenderers(state).fileNameRenderer.render(
            book,
            state.downloadBookMetadata ? metadata : undefined
          )
      );
    }
  }

  private useSimple(key: TemplateKey): void {
    this.editor.clear(key);
    actions.setTemplate(key);
    this.show(key === 'fileNameTemplate' ? 'Library' : 'Notes');
    new Notice('Simple settings active. Your template is saved for later.');
  }

  private template(key: TemplateKey): void {
    const state = get(settingsStore);
    const open = () => {
      this.editor.key = key;
      this.show('Templates');
    };
    if (!state[key]) {
      const text = state.inactiveTemplates[key]
        ? 'View saved template'
        : 'Use a custom template';
      button(this.controls, text, open, 'code').addClass('ks-link');
      return;
    }
    const mode = this.controls.createDiv({ cls: 'ks-mode' });
    mode.createEl('strong', { text: labels[key] + ' template active' });
    mode.createEl('small', { text: 'Switch back and keep your saved template for later.' });
    const buttons = mode.createDiv({ cls: 'ks-between' });
    button(buttons, 'Use simple settings', () => this.useSimple(key)).addClass('ks-simple');
    button(buttons, 'Edit template', open).addClass('ks-link');
  }

  private toggle(
    key: string,
    label: string,
    description: string,
    value: boolean,
    onChange: (v: boolean) => void
  ): void {
    const setting = new Setting(this.controls).setName(label);
    setting.settingEl.dataset.key = key;
    if (description) setting.setDesc(description);
    setting.addToggle((t) => {
      t.setValue(value).onChange((next) => {
        onChange(next);
        this.refresh();
      });
      t.toggleEl.setAttribute('aria-label', label);
    });
  }

  private choice<K extends 'format' | 'personal' | 'separator'>(
    key: K,
    label: string,
    values: Appearance[K][]
  ): void {
    const current = get(settingsStore).appearance[key];
    new Setting(this.controls).setName(label).addDropdown((d) => {
      d.selectEl.setAttribute('aria-label', label);
      for (const v of values) d.addOption(v, v === 'Legacy' ? 'Classic (surname-title)' : v);
      d.setValue(current).onChange((v) => {
        actions.setAppearance({ [key]: v });
        this.refresh();
      });
    });
  }

  private library(): void {
    const state = get(settingsStore);
    heading(this.controls, 'Library', true);
    this.controls.createEl('small', {
      text: 'Changes apply to new files. Existing notes stay in place.',
    });
    const path = normalizePath(state.highlightsFolder) || '/';
    const label = path === '/' ? 'Vault root' : path;
    new Setting(this.controls)
      .setName('Highlights folder')
      .setDesc(isVaultFolder(this.app.vault, path) ? label : label + ' (missing)')
      .addButton((b) =>
        b
          .setButtonText('Browse')
          .onClick(() => openFolderPicker(this.app, () => this.renderStudio()))
      );
    if (!state.fileNameTemplate)
      this.choice('format', 'Filename', [
        'Author – Title',
        'Title – Author',
        'Title',
        'Legacy',
      ]);
    this.template('fileNameTemplate');
    if (!state.fileNameTemplate || /\btitle\b/.test(state.fileNameTemplate)) {
      this.toggle(
        'cleanup',
        'Remove text in parentheses',
        'Applies to filenames only. The original title stays intact.',
        state.appearance.cleanup,
        (cleanup) => actions.setAppearance({ cleanup })
      );
    }
    const example = this.controls.createDiv({ cls: 'ks-example' });
    example.createEl('small', { text: 'Original title' });
    this.original = example.createEl('strong');
    example.createEl('small', { text: 'New filename' });
    this.filename = example.createEl('strong');
    const ignored = state.ignoredBooks ?? [];
    new Setting(this.controls)
      .setName('Ignored books')
      .setDesc(
        ignored.length
          ? String(ignored.length) + ' title ' + (ignored.length === 1 ? 'phrase' : 'phrases')
          : 'Skip books by title or phrase.'
      )
      .addButton((b) =>
        b.setButtonText(ignored.length ? 'Edit' : 'Add titles').onClick(() =>
          new IgnoredModal(
            this.app,
            ignored,
            samples.map((s) => s.entry.book.title),
            () => this.renderStudio()
          ).open()
        )
      );
  }

  private notes(): void {
    const state = get(settingsStore);
    const a = state.appearance;
    heading(this.controls, 'Notes & highlights', true);
    if (!state.highlightTemplate) {
      heading(this.controls, 'Highlight style');
      const styles = this.controls.createDiv({ cls: 'ks-styles' });
      const choices: Appearance['style'][] = ['Plain', 'Quote', 'Marked'];
      for (const style of choices) {
        const item = button(
          styles,
          style,
          () => {
            actions.setAppearance({ style });
            for (const other of Array.from(styles.querySelectorAll('button')))
              other.setAttribute('aria-pressed', String(other === item));
            this.refresh();
          },
          style === 'Plain' ? 'align-left' : style === 'Quote' ? 'quote' : 'highlighter'
        );
        item.setAttribute('aria-pressed', String(style === a.style));
      }
      this.choice('separator', 'Between highlights', ['Line', 'Space', 'Dots']);
      this.choice('personal', 'Personal notes', ['Callout', 'Plain text', 'Italic']);
      this.toggle('link', 'Link to Kindle locations', '', a.link, (link) =>
        actions.setAppearance({ link })
      );
    }
    this.template('highlightTemplate');
    this.toggle(
      'includeBlockIds',
      'Include block IDs',
      'Let other notes link to individual highlights. Applies to new books only.',
      state.includeBlockIds,
      (include) => {
        actions.setIncludeBlockIds(include);
        this.controls.empty();
        this.notes();
        this.controls
          .querySelector<HTMLElement>('[data-key="includeBlockIds"] .checkbox-container')
          ?.focus({ preventScroll: true });
      }
    );
    if (state.includeBlockIds) {
      this.toggle(
        'hideBlockIds',
        'Hide block IDs in Live Preview',
        'Edit a line to reveal its ID. This also applies to existing block IDs.',
        state.hideBlockIds,
        actions.setHideBlockIds
      );
    } else {
      this.controls.createEl('small', {
        cls: 'ks-mode',
        text: 'New highlights go at the end of each note. Back up the plugin’s local tracking folder with your vault.',
      });
    }
    const more = button(
      this.controls,
      'More formatting',
      () => {
        this.expanded = !this.expanded;
        this.renderStudio();
        this.controls
          .querySelector<HTMLButtonElement>('.ks-more')
          ?.focus({ preventScroll: true });
      },
      this.expanded ? 'chevron-up' : 'chevron-down'
    );
    more.addClass('ks-more');
    more.setAttribute('aria-expanded', String(this.expanded));
    if (this.expanded) {
      this.toggle(
        'breaks',
        'Restore Chinese line breaks',
        'Start a new line after sentence punctuation followed by a space.',
        a.breaks,
        (breaks) => actions.setAppearance({ breaks })
      );
      heading(this.controls, 'Book note');
      if (!state.fileTemplate)
        this.toggle(
          'legacyNote',
          'Include book details',
          'Add a metadata section to new notes.',
          !!a.legacyNote,
          (legacyNote) => actions.setAppearance({ legacyNote })
        );
      this.template('fileTemplate');
    }
  }

  private sync(): void {
    const state = get(settingsStore);
    const region = AmazonRegions[state.amazonRegion];
    heading(this.controls, 'Sync', true);
    heading(this.controls, 'Amazon Kindle');
    if (state.isLoggedIn) {
      const count = this.fileManager.getKindleFiles().length;
      const when = state.lastSyncDate
        ? 'Last synced ' + window.moment(state.lastSyncDate).fromNow()
        : 'No successful sync yet';
      new Setting(this.controls)
        .setName('Signed in to Amazon')
        .setDesc(String(count) + ' books · ' + when)
        .addButton((b) =>
          b
            .setButtonText('Sign out')
            .setDisabled(syncCancellation.isActive)
            .onClick(async () => {
              if (syncCancellation.isActive) return;
              b.setDisabled(true).setButtonText('Signing out…');
              ee.emit('startLogout');
              try {
                await clearSessionData();
                actions.logout();
                ee.emit('logoutSuccess');
              } catch {
                ee.emit('logoutFailure');
              }
              this.renderStudio();
            })
        );
    }
    const store = new Setting(this.controls)
      .setName('Amazon region')
      .setDesc(region.notebookUrl);
    store.settingEl.addClass('ks-region');
    store.addDropdown((d) => {
      d.selectEl.setAttribute('aria-label', 'Amazon region');
      for (const k of orderedAmazonRegions()) {
        d.addOption(k, AmazonRegions[k].name + ' (' + AmazonRegions[k].hostname + ')');
      }
      d.setValue(state.amazonRegion)
        .setDisabled(syncCancellation.isActive)
        .onChange((value) => {
          if (!syncCancellation.isActive)
            actions.setAmazonRegion(value as AmazonAccountRegion);
          this.renderStudio();
        });
    });
    this.toggle(
      'startup',
      'Sync on startup',
      'Check Amazon when Obsidian opens.',
      state.syncOnBoot,
      actions.setSyncOnBoot
    );
    this.toggle(
      'metadata',
      'Download book details',
      'Get the ISBN, publisher and page count from product pages on ' +
        region.hostname +
        ' when a template needs them.',
      state.downloadBookMetadata,
      actions.setDownloadBookMetadata
    );
    heading(this.controls, 'My Clippings');
    this.toggle(
      'remember',
      'Remember the last file',
      'Reuse the file on this device. Ask again if it’s missing.',
      state.rememberClippings,
      (value) => {
        actions.setRememberClippings(value);
        this.renderStudio();
      }
    );
    if (state.rememberClippings && state.clippingsPath) {
      new Setting(this.controls)
        .setName('Saved file')
        .setDesc(state.clippingsPath)
        .addButton((b) =>
          b.setButtonText('Forget file').onClick(() => {
            actions.setClippingsPath();
            this.renderStudio();
          })
        );
    }
  }
}
