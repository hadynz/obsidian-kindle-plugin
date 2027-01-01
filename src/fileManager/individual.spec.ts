import type { MetadataCache, TFolder, Vault } from 'obsidian';
import { get } from 'svelte/store';

import type { Book, Highlight } from '~/models';
import { settingsStore } from '~/store';
import { captureImportSettings } from '~/sync/importSettings';
import { syncCancellation } from '~/sync/syncCancellation';
import SyncManager from '~/sync/syncManager';
import { readFrontmatter } from '~/utils';

import { MemoryVault } from '../../tests/memoryVault';

import FileManager from './index';

jest.mock(
  'obsidian',
  () => ({
    ...jest.requireActual<typeof import('obsidian')>('obsidian'),
    normalizePath: (path: string) => path.replace(/^\//, ''),
    TFile: class {},
    TFolder: class {},
  }),
  { virtual: true }
);
jest.mock('~/scraper', () => ({}));

const book: Book = { title: 'Field Notes', author: 'Ada', id: '1' };
const middle: Highlight = { text: 'A trail', note: 'Attached', location: '40-42', id: '2' };
const tied: Highlight = { text: 'More', location: '40', id: '3' };
const first: Highlight = { text: 'Opening', location: '1', id: '4' };
const path = 'Books/Ada – Field Notes.md';
const folder = 'Books/Highlights/Ada – Field Notes/';
const base = 'Books/Book highlights.base';

function setup(enabled = true) {
  const mem = new MemoryVault();
  const { vault, files, cache } = mem;
  const dirs = new Map<string, TFolder>([['Books', mem.books]]);
  const file = (name: string) => files.find((f) => f.path === name);
  const create = vault.create.getMockImplementation();
  const folders = jest.fn((name: string) => {
    const dir = mem.folder([]);
    dirs.set(name, dir);
    return Promise.resolve(dir);
  });
  const api = {
    ...vault,
    createFolder: folders,
    getAbstractFileByPath: (name: string) => dirs.get(name) ?? file(name),
  };
  const manager = () =>
    new SyncManager(
      new FileManager(
        api as unknown as Vault,
        cache as unknown as MetadataCache,
        '.obsidian/plugins/kindle',
        () => enabled
      )
    );
  const sync = async (rows: Highlight[], source = book) => {
    const run = manager();
    return run.syncBook(source, rows, await run.indexVault([source]));
  };
  const children = () => files.filter((f) => f.path.startsWith(folder));
  return { ...mem, manager, sync, file, children, create };
}

beforeEach(() => {
  settingsStore.actions.setHighlightsFolder('Books');
  settingsStore.actions.setIndividualHighlights(true);
  settingsStore.actions.setHighlightFilename('book');
  settingsStore.actions.setIncludeBlockIds(true);
  settingsStore.actions.setDownloadBookMetadata(false);
  settingsStore.actions.setFileTemplate(undefined);
  settingsStore.actions.setHighlightTemplate(undefined);
});

it('embeds one shared Base and keeps child notes out of book matching', async () => {
  const { sync, file, children, manager, files } = setup();
  expect(await sync([middle, tied, middle])).toBe(3);
  expect(children().map((f) => f.path.slice(folder.length))).toEqual([
    'Field Notes 40.md',
    'Field Notes 40 (2).md',
    'Field Notes 40 (3).md',
  ]);
  expect(file(path).text).toContain('![[Books/Book highlights.base]]');
  expect(file(path).text).not.toContain(middle.text);
  expect(file(base).text).toContain('note.book == this.file.asLink()');
  const child = readFrontmatter(children()[0].text);
  expect(child.data).toMatchObject({
    book: '[[Books/Ada – Field Notes]]',
    author: 'Ada',
    passage: 'A trail',
    location: 40,
    tags: [],
  });
  expect(child.content).toContain('Attached');
  expect(child.content).toContain('## My thoughts');
  expect(child.content).not.toContain('^ref-');
  expect((await manager().indexVault([book])).match(book)).toMatchObject({
    kind: 'matched',
    item: { file: { path } },
  });
  file(base).text += '\n# Keep my custom views';
  await sync([middle], { ...book, id: '7', title: 'Another' });
  expect(files.filter((f) => f.path.endsWith('.base'))).toHaveLength(1);
  expect(file(base).text).toContain('Keep my custom views');
});

it('respects the layout chosen for each book across preference and source changes', async () => {
  const { sync, file, children, vault } = setup();
  settingsStore.actions.setHighlightFilename('location');
  await sync([middle]);
  const saved = children()[0];
  saved.text += '\nPersonal journal';
  saved.path = folder + 'My own title.md';
  file(path).text += '\nMy summary';
  settingsStore.actions.setIndividualHighlights(false);
  settingsStore.actions.setHighlightFilename('book');
  const amazon = { ...book, asin: 'K1' };
  expect(await sync([first, { ...middle, location: '40' }], amazon)).toBe(1);
  expect(file(folder + 'Loc. 1.md').text).toContain('kindle://');
  expect(file(path).text).toContain('My summary');
  expect(file(path).text).toContain('kindle-highlightsCount: 2');
  expect(saved.text).toContain('Personal journal');
  expect(await sync([middle])).toBe(0);
  expect(await sync([first, middle], amazon)).toBe(0);
  expect(vault.process).toHaveBeenCalledTimes(1);
  const other = { ...book, title: 'Different', id: '10' };
  await sync([middle], other);
  settingsStore.actions.setIndividualHighlights(true);
  await sync([first, middle], other);
  expect(file('Books/Ada – Different.md').text).toContain(first.text);
  expect(children()).toHaveLength(2);
});

it('uses the captured settings, including templates, for a whole import', async () => {
  const { manager, children, file } = setup();
  settingsStore.actions.setFileTemplate('# {{ title }}\n{{ highlights }}\n## Journal');
  settingsStore.actions.setHighlightTemplate('> {{ text }} {{ note }} by {{ author }}');
  const settings = captureImportSettings();
  settingsStore.actions.setIndividualHighlights(false);
  settingsStore.actions.setHighlightTemplate(undefined);
  const run = manager();
  await run.syncBook(book, [middle], await run.indexVault([book]), undefined, settings);
  expect(children()[0].text).toContain('> A trail Attached by Ada');
  expect(file(path).text).toContain('## Journal');
  expect(get(settingsStore).individualHighlights).toBe(false);
});

it('keeps standalone notes, page numbers, and unlocated passages distinct', async () => {
  const { sync, children } = setup();
  settingsStore.actions.setHighlightFilename('location');
  const rows = [
    { id: '1', text: '', note: 'Standalone', page: '12' },
    { id: '2', text: 'Unknown' },
    { id: '3', text: 'No location' },
  ];
  await sync(rows);
  expect(children().map((f) => f.path.slice(folder.length))).toEqual([
    'Page 12.md',
    'Highlight.md',
    'Highlight (2).md',
  ]);
  expect(readFrontmatter(children()[0].text).data.passage).toBe('Standalone');
  expect(await sync(rows)).toBe(0);
});

it('does not replace unrelated files and retries an interrupted first import in any order', async () => {
  const { sync, vault, file, children, create } = setup();
  const occupied = await vault.create(folder + 'Field Notes 40.md', 'Personal');
  vault.create.mockImplementation((name, text) => {
    if (name === path) return Promise.reject(Error('No space'));
    return create(name, text);
  });
  await expect(sync([middle, tied])).rejects.toThrow('No space');
  expect(file(path)).toBeUndefined();
  children()[1].text += '\nMy notes';
  vault.create.mockImplementation(create);
  expect(await sync([tied, middle])).toBe(2);
  expect(occupied.text).toBe('Personal');
  expect(children()).toHaveLength(3);
  expect(children()[1].text).toContain('My notes');
  expect(await sync([middle, tied])).toBe(0);
});

it('can resume after a failed parent update without losing concurrent edits', async () => {
  const { sync, vault, file, children, create } = setup();
  await sync([middle]);
  vault.create.mockImplementationOnce((name, text) => {
    file(path).text += '\nChanged during sync';
    return create(name, text);
  });
  await expect(sync([first])).rejects.toThrow(/changed during sync/);
  expect(file(path).text).toContain('kindle-highlightsCount: 1');
  expect(await sync([first])).toBe(1);
  expect(file(path).text).toContain('Changed during sync');
  expect(children()).toHaveLength(2);
});

it('stops before writing another note on cancellation and resumes without duplicates', async () => {
  const { sync, vault, file, children, create } = setup();
  const task = syncCancellation.start('my-clippings');
  try {
    vault.create.mockImplementation((name, text) => {
      if (name.startsWith(folder)) syncCancellation.cancel();
      return create(name, text);
    });
    await sync([middle, tied]);
    expect(children()).toHaveLength(1);
    expect(file(path)).toBeUndefined();
  } finally {
    task.finish();
  }
  vault.create.mockImplementation(create);
  await sync([tied, middle]);
  expect(children()).toHaveLength(2);
});

it('fails safely without Bases, a usable book template or a free Base path', async () => {
  const disabled = setup(false);
  await expect(disabled.sync([middle])).rejects.toThrow(/Enable the Bases/);
  expect(disabled.files).toHaveLength(0);
  const { sync, files, vault } = setup();
  settingsStore.actions.setFileTemplate('No table');
  await expect(sync([middle])).rejects.toThrow(/highlights/);
  expect(files).toHaveLength(0);
  settingsStore.actions.setFileTemplate(undefined);
  const existing = await vault.create(base, 'Other database');
  await expect(sync([middle])).rejects.toThrow(/different file/);
  expect(existing.text).toBe('Other database');
  expect(files).toHaveLength(1);
});

it('rejects invalid layout properties and missing import history before writing', async () => {
  const { sync, file, children, snapshots } = setup();
  await sync([middle]);
  const before = file(path).text;
  file(path).text = before.replace(
    /^kindle-highlightFolder: .*$/m,
    'kindle-highlightFolder: ../outside'
  );
  await expect(sync([first])).rejects.toThrow(/properties/);
  file(path).text = before;
  snapshots.clear();
  await expect(sync([first])).rejects.toThrow(/history/);
  expect(children()).toHaveLength(1);
});
