import { App, Component, MarkdownRenderer, setIcon } from 'obsidian';

import type { BookHighlight } from '~/models';
import { getRenderers } from '~/rendering';
import type { Settings, TemplateKey } from '~/store/settingsStore';
import { withBlockIds } from '~/sync/diffManager/helpers';
import { hash } from '~/utils';

import { button } from './ui';

// Original sample passages. No user notes or Amazon requests are needed for previews.
const examples = [
  [
    'The Way of Kings (The Stormlight Archive)',
    'Brandon Sanderson',
    'Kings',
    'The smallest promise can hold a whole bridge crew together.',
    'Where could I make a smaller promise and keep it every day?',
    'A map tells you where a road ends. It can’t tell you who you’ll meet along the way.',
  ],
  [
    '三体（精装版）',
    '刘慈欣',
    '三体',
    '夜空中的每一颗星，都是一段遥远的往事。 看得越远，看到的过去就越久。',
    '和读书会聊聊时间与距离。',
    '在宇宙的尺度上，等待也许只是一瞬间。 有时候，一个问题比答案走得更远。',
  ],
  [
    'Getting Things Done (Revised Edition)',
    'David Allen',
    'GTD',
    'Before a project goes on the list, decide what your hands will actually do next.',
    'Rewrite my Monday list with a verb at the start of every item.',
    'Put the reminder where you will see it at the moment you can act on it.',
  ],
  [
    'Midnight in Cairo (Illustrated Edition)',
    'Raphael Cormack',
    'Cairo',
    'The city kept two clocks. One followed the sun and the other waited for the orchestra.',
    'Look for a map of the old theatre district.',
    'In the margins of a playbill, an entire neighbourhood comes back to life.',
  ],
];

export const samples = examples.map(([title, author, short, text, note, second], index) => {
  const asin = 'B000DEMO0' + String(index);
  const entry: BookHighlight = {
    book: {
      title,
      author,
      id: hash(title),
      asin,
      url: 'https://amazon.com/dp/' + asin,
      lastAnnotatedDate: new Date(2025, 3, 15),
    },
    highlights: withBlockIds([
      {
        id: hash(text),
        text,
        note,
        color: 'yellow',
        location: '842',
        page: '84',
        createdDate: new Date(2025, 3, 14),
      },
      {
        id: hash(second),
        text: second,
        color: 'blue',
        location: '1045',
        page: '127',
        createdDate: new Date(2025, 3, 15),
      },
    ]),
    metadata: {
      isbn: '978000000000' + String(index),
      pages: '428',
      publisher: 'Example Press',
      publicationDate: '2020',
    },
  };
  return { short, entry };
});

type Sample = { error: string; filename?: string; md?: string };

// Validate drafts even when the preview is closed.
export function renderSample(
  entry: BookHighlight,
  settings: Settings,
  editing?: TemplateKey
): Sample {
  try {
    const { fileNameRenderer, fileRenderer } = getRenderers(settings);
    const { book, metadata, highlights } = entry;
    const details = settings.downloadBookMetadata ? metadata : undefined;
    const filename = fileNameRenderer.render(book, details);
    const md = fileRenderer.render({ ...entry, metadata: details });
    if (editing && settings[editing] !== undefined && !settings[editing].trim())
      throw Error('Enter a template or discard your edits.');
    if (editing === 'fileNameTemplate' && !filename.replace(/\.md$/i, '').trim())
      throw Error('The filename is empty. Try {{ title }}.');
    // A template must also work for existing books that use inline references.
    const validation =
      !settings.includeBlockIds &&
      (editing === 'fileTemplate' || editing === 'highlightTemplate')
        ? getRenderers({ ...settings, includeBlockIds: true }).fileRenderer.render({
            ...entry,
            metadata: details,
          })
        : md;
    if (editing === 'fileTemplate' && !validation.includes('^ref-'))
      throw Error('Include {{ highlights }} so your passages appear.');
    if (
      editing === 'highlightTemplate' &&
      !highlights.every((h) => validation.includes('^ref-' + h.id))
    )
      throw Error('Include {{ text }} so sync can identify each highlight.');

    return { filename, md, error: '' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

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
    const ignored = settings.ignoredBooks?.some((phrase) =>
      this.entry.book.title.toLowerCase().includes(phrase.toLowerCase())
    );
    parent.createEl('small', {
      cls: 'ks-caption',
      text: ignored
        ? 'This book matches your ignore list.'
        : draft
        ? 'Previewing an unsaved draft.'
        : 'Sample passages only. Your vault is untouched.',
    });
    if (sample.error) {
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
