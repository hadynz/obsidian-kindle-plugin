import { get } from 'svelte/store';

import type FileManager from '~/fileManager';
import type { Book, Highlight, KindleFile } from '~/models';
import { settingsStore } from '~/store';
import { DiffManager } from '~/sync/diffManager';
import { withBlockIds } from '~/utils/highlightIdentity';

import { Appearance, defaultAppearance, legacyAppearance } from './appearance';
import { getRenderers, resolveTemplates } from './';

const book: Book = {
  id: '123',
  author: 'Jo Reader',
  title: 'A Book (Revised Edition)',
  asin: 'B123',
};
const highlight: Highlight = {
  id: '1',
  text: 'Passage',
  note: 'Personal note',
  location: '50',
};
const renderers = (changes: Partial<Appearance> = {}) =>
  getRenderers({ appearance: { ...defaultAppearance, ...changes } });

describe('Studio filenames', () => {
  it.each([
    ['三体（精装版）', '三体'],
    ['Book (Paperback) Volume 1', 'Book Volume 1'],
    ['Title（one (two)） (three)', 'Title'],
    ['(All in parentheses)', '(All in parentheses)'],
    ['Title（unfinished', 'Title（unfinished'],
    ['Title（wrong)', 'Title（wrong)'],
    ["Alice's adventures: part 1", "Alice's adventures - part 1"],
  ])('only removes balanced groups from %s', (title, expected) => {
    const { fileNameRenderer } = renderers({ format: 'Title' });
    expect(fileNameRenderer.render({ ...book, title }, {})).toBe(expected + '.md');
  });

  it('keeps author text, original metadata and explicitly requested full titles', () => {
    const original = { ...book, title: '三体（精装版）', author: '刘慈欣 (author)' };
    expect(renderers().fileNameRenderer.render(original, {})).toBe(
      '刘慈欣 (author) – 三体.md'
    );
    expect(
      renderers({ cleanup: false, format: 'Title – Author' }).fileNameRenderer.render(
        original,
        {}
      )
    ).toBe('三体（精装版） – 刘慈欣 (author).md');
    const { fileNameRenderer } = getRenderers({
      appearance: defaultAppearance,
      fileNameTemplate: '{{ title }}-{{ longTitle }}-{{ asin }}-{{ isbn }}',
    });
    expect(fileNameRenderer.render(original, { isbn: '987' })).toBe(
      '三体-三体（精装版）-B123-987.md'
    );
    expect(original.title).toBe('三体（精装版）');
  });

  it('preserves legacy title shortening until the user changes cleanup', () => {
    const original = { ...book, title: '三体（精装版）' };
    const legacy = getRenderers({ appearance: legacyAppearance });
    expect(legacy.fileNameRenderer.render(original, {})).toBe('Reader-三体（精装版）.md');
    const modern = renderers({ ...legacyAppearance, legacyTitle: false });
    expect(modern.fileNameRenderer.render(original, {})).toBe('Reader-三体.md');
  });

  it('avoids orphan separators and rejects empty custom filenames', () => {
    expect(renderers().fileNameRenderer.render({ ...book, author: '' }, {})).toBe('A Book.md');
    const { fileNameRenderer } = getRenderers({
      appearance: defaultAppearance,
      fileNameTemplate: '{{ isbn }}',
    });
    expect(() => fileNameRenderer.render(book, {})).toThrow('empty filename');
  });
});

describe('Studio highlights', () => {
  it('preserves the original file, metadata and highlight defaults on upgrades', () => {
    const legacy = getRenderers({ appearance: legacyAppearance });
    expect(legacy.fileNameRenderer.render(book, {})).toBe('Reader-A Book.md');
    expect(legacy.fileRenderer.render({ book, highlights: [highlight] })).toContain(
      '## Metadata'
    );
    expect(legacy.highlightRenderer.render(highlight, book)).toBe(
      'Passage — location: [50](kindle://book?action=open&asin=B123&location=50) ^ref-1\n\nPersonal note\n\n---'
    );
    const custom = getRenderers({
      appearance: legacyAppearance,
      fileNameTemplate: '{{ title }}',
      highlightTemplate: '\n\n{{ text }}\n\n',
    });
    expect(custom.fileNameRenderer.render({ ...book, title: 'Title: Subtitle' }, {})).toBe(
      'Title.md'
    );
    expect(custom.highlightRenderer.render(highlight, book)).toBe('Passage ^ref-1');
  });

  it('renders personal callouts, links and standalone notes with one reference each', () => {
    const { fileRenderer, highlightRenderer } = renderers();
    const lone = { id: '2', note: 'Memo', text: '' };
    const first = highlightRenderer.render(highlight, book);
    const second = highlightRenderer.render(lone, book);
    expect(first).toBe(
      'Passage [Loc. 50](kindle://book?action=open&asin=B123&location=50) ^ref-1\n\n> [!note] My note\n> Personal note\n\n---\n'
    );
    expect(second).toBe('> [!note] My note ^ref-2\n> Memo\n\n---\n');
    const content = fileRenderer.render({ book, highlights: [highlight, lone] });
    expect(content).toBe('# A Book\nJo Reader\n\n## Highlights\n\n' + first + '\n' + second);
  });

  it('shows the printed page when a file has no Kindle location', () => {
    const row = { ...highlight, location: undefined, page: 'xiv' };
    const result = renderers().highlightRenderer.render(row, book);
    expect(result).toContain('Page xiv');
    expect(result).not.toContain('kindle://');
    expect(renderers({ link: false }).highlightRenderer.render(row, book)).not.toContain(
      'Page xiv'
    );
  });

  it('retains plain locations for clippings without a Kindle link', () => {
    const fragment = renderers().highlightRenderer.render(highlight, {
      ...book,
      asin: undefined,
    });
    expect(fragment).toContain('Loc. 50 ^ref-1');
    expect(fragment).not.toContain('](');
  });

  it.each([
    ['Plain', 'Passage ^ref-1'],
    ['Marked', '==Passage== ^ref-1'],
    ['Quote', '> Passage ^ref-1'],
  ] as const)('renders %s with the same block identity', (style, expected) => {
    const { highlightRenderer } = renderers({
      style,
      link: false,
      separator: 'Dots',
      personal: 'Italic',
    });
    expect(highlightRenderer.render(highlight, book)).toBe(
      expected + '\n\n*Personal note*\n\n· · ·\n'
    );
  });

  it('uses the same separators when a simple template is copied into the editor', () => {
    const appearance: Appearance = {
      ...defaultAppearance,
      separator: 'Space',
      personal: 'Plain text',
    };
    const settings = { appearance, ...resolveTemplates({ appearance }) };
    const entry = { book, highlights: [highlight, { ...highlight, id: '2' }] };
    const copy = getRenderers(settings).fileRenderer.render(entry);
    expect(copy).toEqual(getRenderers({ appearance }).fileRenderer.render(entry));
    expect(copy).toContain('Personal note\n\nPassage');
  });

  it('keeps custom whitespace and literal substitution tokens', () => {
    const { highlightRenderer } = getRenderers({
      appearance: defaultAppearance,
      highlightTemplate: '\n\n{{ text }} $&\n\n\n',
    });
    expect(highlightRenderer.render(highlight, book)).toBe('\n\nPassage $& ^ref-1\n\n\n');
  });

  it.each(Array.from('。！？…」』）】'))(
    'restores a break after %s only when enabled',
    (mark) => {
      const text = `开头${mark} \t 下一行${mark}没有空格\nEnglish. Next`;
      const row = { ...highlight, text, note: '' };
      const render = (breaks: boolean) =>
        getRenderers({
          appearance: { ...defaultAppearance, breaks, link: false },
          includeBlockIds: false,
        }).highlightRenderer.render(row, book);
      expect(render(false)).toContain(text);
      expect(render(true)).toContain(`开头${mark}\n下一行${mark}没有空格\nEnglish. Next`);
      expect(row.text).toBe(text);
    }
  );

  it('restores Chinese breaks only for display, preserving original text and IDs', () => {
    const [row] = withBlockIds([{ ...highlight, text: '一。 二。', note: '三。 四。' }]);
    const render = (breaks: boolean) =>
      renderers({ breaks, style: 'Quote', link: false }).highlightRenderer.render(row, book);
    expect(render(false)).toContain('> 一。 二。 ^ref-' + row.id);
    expect(render(true)).toContain('> 一。 ^ref-' + row.id + '\n> 二。');
    expect(render(true)).toContain('> 三。 四。');
    expect(row.text).toBe('一。 二。');
  });
});

it('renders the same output when passages arrive out of order and keeps their identities', async () => {
  const file = { book } as KindleFile;
  const all = [
    { id: '0', text: 'Opening', location: '1' },
    highlight,
    { id: '2', text: '一。 二。', location: '60' },
  ];
  settingsStore.actions.setIncludeBlockIds(true);
  settingsStore.actions.setAppearance({ style: 'Marked', separator: 'Dots', breaks: true });
  const render = (rows: Highlight[]) =>
    getRenderers(get(settingsStore)).fileRenderer.render({
      book,
      highlights: withBlockIds(rows),
    });
  let contents = render([highlight]);
  const manager = {
    readFile: () => Promise.resolve(contents),
    updateFile: (_file: KindleFile, _book: Book, value: string) => {
      contents = value;
    },
  } as unknown as FileManager;
  const diff = await DiffManager.create(manager, file);
  await diff.applyDiffs(book, all, diff.diff(all, true));
  expect(contents).toBe(render(all));
  settingsStore.actions.setAppearance({ ...defaultAppearance });
  const repeat = await DiffManager.create(manager, file);
  expect(repeat.diff(all, true)).toEqual([]);
});
