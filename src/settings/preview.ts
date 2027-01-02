import { App, Component, MarkdownRenderer, setIcon, stringifyYaml } from 'obsidian';

import { ignoredTitle } from '~/ignoredBooks';
import { missingProperties } from '~/metadata/properties';
import type { BookHighlight } from '~/models';
import { baseEmbed } from '~/rendering/individual';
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
    draft = false,
    highlightOnly = false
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
    if (!highlightOnly || !sample.highlight)
      this.renderFile(
        paper,
        settings,
        sample.filename,
        this.source || !sample.highlight
          ? sample.md
          : sample.md.replace(
              baseEmbed(settings.highlightsFolder),
              '*Book highlights · ' + String(this.entry.highlights.length) + ' rows*'
            ),
        missingProperties({}, this.entry.metadata ?? {}, settings.metadata)
      );
    if (sample.highlight)
      this.renderFile(paper, settings, sample.highlight.filename, sample.highlight.md);
  }

  private renderFile(
    paper: HTMLElement,
    settings: Settings,
    filename: string,
    md: string,
    props?: Record<string, unknown>
  ): void {
    const path = paper.createDiv({ cls: 'ks-path' });
    setIcon(path.createSpan({ cls: 'ks-icon' }), 'file-text');
    const folder = settings.highlightsFolder;
    path.createSpan({ text: (folder === '/' ? '' : folder + '/') + filename });
    if (props && Object.keys(props).length) {
      if (this.source) md = '---\n' + stringifyYaml(props) + '---\n' + md;
      else {
        const properties = paper.createDiv({ cls: 'ks-properties' }).createEl('dl');
        for (const [key, value] of Object.entries(props)) {
          properties.createEl('dt', { text: key });
          properties.createEl('dd', {
            text: Array.isArray(value) ? value.join(' · ') : String(value),
          });
        }
      }
    }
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
      const text =
        settings.individualHighlights || !settings.includeBlockIds
          ? md
          : md.replace(/(^|\s)(\^ref-[\w-]+)(?=\s*$)/gm, (_, space: string, id: string) =>
              settings.hideBlockIds ? '' : space + '`' + id + '`'
            );
      if (!this.component) {
        this.component = new Component();
        this.component.load();
      }
      const component = this.component;
      const render = MarkdownRenderer.render(this.app, text, body, '', component);
      void render.catch(() =>
        body.setText('Preview unavailable. Switch to Markdown to see the source.')
      );
    }
  }
}
