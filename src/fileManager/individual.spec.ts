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
import { upgradeHighlightsBase } from './individual';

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
const path = 'Books/Books/Ada – Field Notes.md';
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
  settingsStore.actions.setTemplate('individualTemplate');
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
  expect(file(base).text).toContain(
    'this.file.ext == "base" || note.book == this.file.asLink()'
  );
  expect(readFrontmatter(file(path).text).data['kindle-highlightFolder']).toBe(
    'Highlights/Ada – Field Notes'
  );
  const child = readFrontmatter(children()[0].text);
  expect(child.data).toMatchObject({
    book: '[[Books/Books/Ada – Field Notes]]',
    author: 'Ada',
    passage: 'A trail',
    location: 40,
    tags: [],
  });
  expect(child.content.trimEnd()).toBe(
    '[[Books/Books/Ada – Field Notes|Field Notes]]\n\nA trail Loc. 40-42\n\n> [!note] My note\n> Attached'
  );
  expect((await manager().indexVault([book])).match(book)).toMatchObject({
    kind: 'matched',
    item: { file: { path } },
  });
  file(base).text += '\n# Keep my custom views';
  await sync([middle], { ...book, id: '7', title: 'Another' });
  expect(files.filter((f) => f.path.endsWith('.base'))).toHaveLength(1);
  expect(file(base).text).toContain('Keep my custom views');
});

it('upgrades only untouched shared Bases and respects concurrent edits', async () => {
  const { sync, file, vault } = setup();
  await sync([first]);
  const shared = file(base);
  const updated = shared.text;
  const original = updated.replace('this.file.ext == "base" || ', '');
  expect(original).not.toBe(updated);
  const api = { ...vault, getFileByPath: file, cachedRead: vault.read } as unknown as Vault;
  await upgradeHighlightsBase(api, 'Missing');
  shared.text = original + '\n# Custom';
  await upgradeHighlightsBase(api, 'Books');
  expect(vault.process).not.toHaveBeenCalled();
  shared.text = original;
  vault.process.mockImplementationOnce((target, change) => {
    target.text = change(target.text + '\n# Personal');
    return Promise.resolve(target.text);
  });
  await upgradeHighlightsBase(api, 'Books');
  expect(shared.text).toBe(original + '\n# Personal');
  shared.text = original.replace(/\n/g, '\r\n');
  await upgradeHighlightsBase(api, 'Books');
  await upgradeHighlightsBase(api, 'Books');
  expect(shared.text).toBe(updated);
  expect(vault.process).toHaveBeenCalledTimes(2);
});

it('leaves an occupied Books path untouched before writing highlights or the Base', async () => {
  const { sync, files, vault } = setup();
  const occupied = await vault.create('Books/Books', 'Private file');
  await expect(sync([first])).rejects.toThrow('Expected a folder');
  expect(files).toEqual([occupied]);
  expect(occupied.text).toBe('Private file');
});

it('continues a legacy book directly inside a destination named Books', async () => {
  const { sync, file, children } = setup();
  await sync([middle]);
  const parent = file(path);
  parent.path = 'Books/Ada – Field Notes.md';
  parent.text = parent.text.replace(
    'kindle-highlightFolder: Highlights/',
    'kindle-highlightFolder: '
  );
  expect(await sync([middle, first])).toBe(1);
  expect(children()).toHaveLength(2);
  expect(readFrontmatter(children()[1].text).data.book).toBe('[[Books/Ada – Field Notes]]');
  expect(file('Book highlights.base')).toBeUndefined();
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
  expect(file('Books/Books/Ada – Different.md').text).toContain(first.text);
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

it('restores the built-in note layout without changing existing notes', async () => {
  const { sync, children } = setup();
  settingsStore.actions.setTemplate(
    'individualTemplate',
    '# {{ title }}\n{{ text }}\n{{ note }}'
  );
  await sync([middle]);
  const saved = children()[0].text;
  expect(readFrontmatter(saved).content).toBe('# Field Notes\nA trail\nAttached');
  expect(readFrontmatter(saved).data.book).toContain('Ada – Field Notes');
  settingsStore.actions.setTemplate(
    'individualTemplate',
    '{{ bookLink }}\n## Reflections\n{{ highlight }}'
  );
  const snapshot = captureImportSettings();
  settingsStore.actions.setTemplate('individualTemplate');
  expect(snapshot.individualTemplate).toContain('Reflections');
  settingsStore.actions.setTemplate('individualTemplate', snapshot.individualTemplate);
  await sync([middle, first]);
  expect(children()[0].text).toBe(saved);
  expect(readFrontmatter(children()[1].text).content).toMatch(
    /Field Notes\]\]\n## Reflections\nOpening/
  );
  settingsStore.actions.setTemplate('individualTemplate');
  await sync([middle, first, tied]);
  expect(readFrontmatter(children()[2].text).content.trimEnd()).toBe(
    '[[Books/Books/Ada – Field Notes|Field Notes]]\n\nMore Loc. 40'
  );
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

it('embeds the Base for a library-only book and creates its first passage later', async () => {
  const { sync, file, children } = setup();
  const kindle = { ...book, asin: 'ABCD' };
  await sync([], { ...kindle, amazonSource: 'library' });
  expect(file(path).text).toContain('![[Books/Book highlights.base]]');
  expect(file(base)).toBeDefined();
  expect(children()).toHaveLength(0);
  file(path).text += '\nReading log\n';
  expect(await sync([first], kindle)).toBe(1);
  expect(await sync([first], kindle)).toBe(0);
  expect(file(path).text).toContain('Reading log');
  expect(children()).toHaveLength(1);
});
