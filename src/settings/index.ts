import {
  App,
  normalizePath,
  Notice,
  PluginSettingTab,
  requireApiVersion,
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
import { Group, group, LegacyPages, page, Row, row } from './navigation';
import { Preview, samples } from './preview';
import { about, companion, IgnoredModal } from './ui';

const actions = settingsStore.actions;
const state = () => get(settingsStore);
const region = () => AmazonRegions[state().amazonRegion];
const folder = () => normalizePath(state().highlightsFolder) || '/';
const folderName = () => (folder() === '/' ? 'Vault root' : folder());
const keys = Object.keys(labels) as TemplateKey[];

function toggle(
  key: string,
  name: string,
  desc: string,
  read: () => boolean,
  change: (value: boolean) => void,
  visible?: () => boolean
): Row {
  return row(
    name,
    (s) => {
      s.settingEl.dataset.key = key;
      if (desc) s.setDesc(desc);
      s.addToggle((t) => {
        t.setValue(read()).onChange(change);
        t.toggleEl.setAttribute('aria-label', name);
      });
    },
    visible
  );
}

function choice<K extends 'format' | 'style' | 'personal' | 'separator'>(
  key: K,
  name: string,
  values: Appearance[K][],
  simple: () => boolean
): Row {
  return row(
    name,
    (s) => {
      s.settingEl.dataset.key = key;
      s.addDropdown((d) => {
        d.selectEl.setAttribute('aria-label', name);
        for (const v of values) d.addOption(v, v === 'Legacy' ? 'Classic (surname-title)' : v);
        d.setValue(state().appearance[key]).onChange((v) =>
          actions.setAppearance({ [key]: v })
        );
      });
    },
    simple
  );
}

export class SettingsTab extends PluginSettingTab {
  private version: string;
  private legacy?: LegacyPages;
  private drafts: Partial<Record<TemplateKey, string>> = {};
  private preview: Preview;

  constructor(app: App, plugin: KindlePlugin, private fileManager: FileManager) {
    super(app, plugin);
    this.version = plugin.manifest.version;
    this.preview = new Preview(app);
  }

  hide(): void {
    this.legacy?.clear();
    this.legacy = undefined;
    this.preview.clear();
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return this.home();
  }

  display(): void {
    this.hide();
    this.legacy = new LegacyPages(this.containerEl, this.home());
    this.legacy.show();
  }

  private refreshVisibility(focus: string): void {
    if (this.legacy) this.legacy.show(focus);
    else if (requireApiVersion('1.13.0')) this.refreshDomState();
  }

  private home(): Group[] {
    return [
      companion(),
      group(
        'Settings',
        this.library(),
        this.sync(),
        this.notes(),
        page(
          'Templates',
          () => {
            const count = keys.filter((k) => state()[k]).length;
            return count ? String(count) + ' custom' : 'Built-in';
          },
          group(undefined, ...keys.map((key) => this.template(key)))
        )
      ),
      about(this.version),
    ];
  }

  private template(key: TemplateKey) {
    const name = labels[key] + ' template';
    return page(
      name,
      () => (state()[key] ? 'Custom' : state().inactiveTemplates[key] ? 'Saved' : 'Built-in'),
      group(undefined, this.previewRow(name, key))
    );
  }

  private previewRow(name: string, key?: TemplateKey): Row {
    return {
      name,
      render: ({ settingEl }) => {
        settingEl.empty();
        settingEl.addClass('ks-studio');
        const form = settingEl.createDiv({ cls: 'ks-controls' });
        const sample = settingEl.createDiv({ cls: 'ks-preview' });
        const editor = key ? new TemplateEditor(key, this.drafts) : undefined;
        const refresh = () => {
          const current = state();
          const problem = this.preview.display(
            sample,
            editor ? editor.preview(current) : current,
            refresh,
            key
          );
          editor?.validate(problem);
        };
        const render = () => {
          form.empty();
          if (editor) {
            editor.display(form, render, refresh, () => {
              editor.clear();
              actions.setTemplate(key);
              render();
              new Notice('Simple settings active. Your template is saved for later.');
            });
          }
          refresh();
        };
        render();
        return () => this.preview.clear();
      },
    };
  }

  private library() {
    const simple = () => !state().fileNameTemplate;
    return page(
      'Library',
      folderName,
      group(
        'Destination',
        row('Highlights folder', (s) => {
          const update = () => {
            s.setDesc(
              isVaultFolder(this.app.vault, folder())
                ? folderName()
                : folderName() + ' (missing)'
            );
          };
          update();
          s.addButton((b) =>
            b.setButtonText('Browse').onClick(() => openFolderPicker(this.app, update))
          );
        }),
        choice(
          'format',
          'Filename',
          ['Author – Title', 'Title – Author', 'Title', 'Legacy'],
          simple
        ),
        toggle(
          'cleanup',
          'Remove text in parentheses',
          'Applies to new filenames only. Original titles stay intact.',
          () => state().appearance.cleanup,
          (cleanup) => actions.setAppearance({ cleanup }),
          () => simple() || /\btitle\b/.test(state().fileNameTemplate)
        ),
        row('New filename', (s) => {
          const { book, metadata } = this.preview.entry;
          return settingsStore.subscribe((current) => {
            try {
              s.setDesc(
                getRenderers(current).fileNameRenderer.render(
                  book,
                  current.downloadBookMetadata ? metadata : undefined
                )
              );
            } catch {
              s.setDesc('Check your filename template.');
            }
          });
        }),
        this.template('fileNameTemplate')
      ),
      group(
        'Filters',
        row('Ignored books', (s) => {
          const render = () => {
            const ignored = state().ignoredBooks ?? [];
            s.setDesc(
              ignored.length
                ? String(ignored.length) +
                    (ignored.length === 1 ? ' title phrase' : ' title phrases')
                : 'Skip books by title or phrase.'
            );
            s.clear();
            s.addButton((b) =>
              b.setButtonText(ignored.length ? 'Edit' : 'Add titles').onClick(() =>
                new IgnoredModal(
                  this.app,
                  ignored,
                  samples.map((sample) => sample.entry.book.title),
                  render
                ).open()
              )
            );
          };
          render();
        })
      )
    );
  }

  private notes() {
    const simple = () => !state().highlightTemplate;
    const ids = () => state().includeBlockIds;
    return page(
      'Notes and highlights',
      () => (simple() ? state().appearance.style : 'Custom'),
      group(
        'Formatting',
        choice('style', 'Highlight style', ['Plain', 'Quote', 'Marked'], simple),
        choice('separator', 'Between highlights', ['Line', 'Space', 'Dots'], simple),
        choice('personal', 'Personal notes', ['Callout', 'Plain text', 'Italic'], simple),
        toggle(
          'link',
          'Link to Kindle locations',
          '',
          () => state().appearance.link,
          (link) => actions.setAppearance({ link }),
          simple
        ),
        page(
          'Preview note',
          () => this.preview.entry.book.title.split(' (')[0],
          group(undefined, this.previewRow('Sample book'))
        )
      ),
      group(
        'Sync behavior',
        row('Include block IDs', (s) => {
          s.settingEl.dataset.key = 'includeBlockIds';
          const describe = () =>
            s.setDesc(
              ids()
                ? 'New books use links to individual highlights and keep them in reading order.'
                : 'For new books, turn on for links and reading order. When off, sync appends highlights. Back up the plugin’s tracking folder with your vault.'
            );
          describe();
          s.addToggle((t) => {
            t.toggleEl.setAttribute('aria-label', 'Include block IDs');
            t.setValue(ids()).onChange((include) => {
              actions.setIncludeBlockIds(include);
              describe();
              this.refreshVisibility('Include block IDs');
            });
          });
        }),
        toggle(
          'hideBlockIds',
          'Hide block IDs in Live Preview',
          'Edit a line to reveal its ID. This also applies to existing block IDs.',
          () => state().hideBlockIds,
          actions.setHideBlockIds,
          ids
        )
      ),
      group(
        undefined,
        page(
          'More formatting',
          () => (simple() ? '' : 'Custom highlight template'),
          group(
            'Formatting',
            toggle(
              'breaks',
              'Restore Chinese line breaks',
              'Start a new line after sentence punctuation followed by a space.',
              () => state().appearance.breaks,
              (breaks) => actions.setAppearance({ breaks })
            ),
            toggle(
              'legacyNote',
              'Include book details',
              'Add a metadata section to new notes.',
              () => !!state().appearance.legacyNote,
              (legacyNote) => actions.setAppearance({ legacyNote }),
              () => !state().fileTemplate
            ),
            this.template('fileTemplate'),
            this.template('highlightTemplate')
          )
        )
      )
    );
  }

  private sync() {
    return page(
      'Sync',
      () => region().hostname,
      group(
        'Amazon Kindle',
        row(
          'Signed in to Amazon',
          (s) => {
            if (!state().isLoggedIn) return;
            const count = this.fileManager.getKindleFiles().length;
            const date = state().lastSyncDate;
            const when = date
              ? 'Last synced ' + window.moment(date).fromNow()
              : 'No successful sync yet';
            s.setDesc(String(count) + ' books · ' + when);
            s.addButton((b) =>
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
                    b.setDisabled(false).setButtonText('Sign out');
                    ee.emit('logoutFailure');
                  }
                  this.refreshVisibility('Amazon region');
                })
            );
          },
          () => state().isLoggedIn
        ),
        row('Amazon region', (s) => {
          s.settingEl.addClass('ks-region');
          s.setDesc(region().notebookUrl);
          s.addDropdown((d) => {
            d.selectEl.setAttribute('aria-label', 'Amazon region');
            for (const k of orderedAmazonRegions()) {
              d.addOption(k, AmazonRegions[k].name + ' (' + AmazonRegions[k].hostname + ')');
            }
            d.setValue(state().amazonRegion)
              .setDisabled(syncCancellation.isActive)
              .onChange((value) => {
                if (!syncCancellation.isActive)
                  actions.setAmazonRegion(value as AmazonAccountRegion);
                d.setValue(state().amazonRegion);
                s.setDesc(region().notebookUrl);
              });
          });
        }),
        toggle(
          'startup',
          'Sync on startup',
          'Check Amazon when Obsidian opens.',
          () => state().syncOnBoot,
          actions.setSyncOnBoot
        ),
        row('Download book details', (s) => {
          s.settingEl.dataset.key = 'metadata';
          s.addToggle((t) =>
            t.setValue(state().downloadBookMetadata).onChange(actions.setDownloadBookMetadata)
          );
          return settingsStore.subscribe(() => {
            s.setDesc(
              'Get the ISBN, publisher and page count from product pages on ' +
                region().hostname +
                ' when a template needs them.'
            );
          });
        })
      ),
      group(
        'My Clippings',
        toggle(
          'remember',
          'Remember the last file',
          'Reuse the file on this device. Ask again if it’s missing.',
          () => state().rememberClippings,
          (value) => {
            actions.setRememberClippings(value);
            this.refreshVisibility('Remember the last file');
          }
        ),
        row(
          'Saved file',
          (s) => {
            s.setDesc(state().clippingsPath ?? '');
            s.addButton((b) =>
              b.setButtonText('Forget file').onClick(() => {
                actions.setClippingsPath();
                this.refreshVisibility('Remember the last file');
              })
            );
          },
          () => !!(state().rememberClippings && state().clippingsPath)
        )
      )
    );
  }
}
