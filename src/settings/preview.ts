import { App, Component, MarkdownRenderer, setIcon } from 'obsidian';

import { ignoredTitle } from '~/ignoredBooks';
import type { BookHighlight } from '~/models';
import type { Settings } from '~/store/settingsStore';

import type { Sample } from './renderSample';
import { samples } from './samples';
import { button } from './ui';

export class Preview {
  private component?: Component;
  private source = false;
  private index = 0;

  constructor(private app: App) {}

  get entry(): BookHighlight {
    return samples[this.index].entry;
  }

  clear(): void {
    this.component?.unload();
    this.component = undefined;
  }

  display(
    parent: HTMLElement,
    settings: Settings,
    refresh: () => void,
    sample: Sample,
    draft = false
  ): void {
    this.clear();
    parent.empty();
    const top = parent.createDiv({ cls: 'ks-sample' });
    const caption = top.createDiv();
    caption.createEl('strong', { text: 'Sample book' });
    caption.createEl('small', { text: this.entry.book.title });
    const books = top.createDiv({ cls: 'ks-covers' });
    samples.forEach(({ entry, short }, i) => {
      const cover = button(books, short, () => {
        this.index = i;
        refresh();
        const covers = parent.querySelectorAll<HTMLButtonElement>('.ks-covers button');
        covers[i]?.focus({ preventScroll: true });
      });
      cover.title = entry.book.title;
      cover.setAttribute('aria-label', entry.book.title);
      cover.setAttribute('aria-pressed', String(this.index === i));
    });
    const paper = parent.createDiv({ cls: 'ks-paper' });
    const views = paper.createDiv({ cls: 'ks-views' });
    for (const source of [false, true]) {
      const tab = button(
        views,
        source ? 'Markdown' : 'Live Preview',
        () => {
          this.source = source;
          refresh();
          parent
            .querySelector<HTMLButtonElement>('.ks-views [aria-pressed="true"]')
            ?.focus({ preventScroll: true });
        },
        source ? 'code' : 'eye'
      );
      tab.setAttribute('aria-pressed', String(source === this.source));
    }
    const ignored = ignoredTitle(settings.ignoredBooks)(this.entry.book.title);
    parent.createEl('small', {
      cls: 'ks-caption',
      text: ignored
        ? 'This book matches your ignore list.'
        : draft
        ? 'Previewing an unsaved draft.'
        : 'Sample passages only. Your vault is untouched.',
    });
    if (sample.error || sample.md === undefined || sample.filename === undefined) {
      paper.createDiv({ cls: 'ks-problem', text: sample.error });
      return;
    }
    const { filename, md } = sample;
    const path = paper.createDiv({ cls: 'ks-path' });
    setIcon(path.createSpan({ cls: 'ks-icon' }), 'file-text');
    const folder = settings.highlightsFolder;
    path.createSpan({ text: (folder === '/' ? '' : folder + '/') + filename });
    if (this.source || !MarkdownRenderer.render) paper.createEl('pre', { text: md });
    else {
      const body = paper.createDiv({ cls: 'markdown-rendered ks-markdown' });
      // Sample links should never open a book or navigate away from Settings.
      body.addEventListener(
        'click',
        (event) => {
          event.preventDefault();
          event.stopPropagation();
        },
        true
      );
      // Obsidian strips real block references in reading mode. Show them as
      // inline code when simulating Live Preview with visible identifiers.
      const text = !settings.includeBlockIds
        ? md
        : md.replace(/(^|\s)(\^ref-[\w-]+)(?=\s*$)/gm, (_, space: string, id: string) =>
            settings.hideBlockIds ? '' : space + '`' + id + '`'
          );
      const component = new Component();
      component.load();
      this.component = component;
      const render = MarkdownRenderer.render(this.app, text, body, '', component);
      void render.catch(() =>
        body.setText('Preview unavailable. Switch to Markdown to see the source.')
      );
    }
  }
}
