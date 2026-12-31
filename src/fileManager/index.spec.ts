import { MetadataCache, TFile, TFolder, Vault } from 'obsidian';

import type { Highlight } from '~/models';
import SyncManager from '~/sync/syncManager';

import FileManager from './index';

jest.mock(
  'obsidian',
  () => ({
    normalizePath: (path: string) => path,
    TFile: class {},
    TFolder: class {},
  }),
  { virtual: true }
);
let mockFolder = 'Books';
jest.mock('~/store', () => ({
  settingsStore: {
    subscribe: (fn: (s: Record<string, unknown>) => void) => {
      fn({ highlightsFolder: mockFolder });
      return jest.fn();
    },
  },
}));
jest.mock('~/scraper', () => ({}));
jest.mock('~/rendering/renderer', () => ({ HighlightIdBlockRefPrefix: '^ref-' }));
jest.mock('~/rendering', () => ({
  getRenderers: () => ({
    fileNameRenderer: { render: () => 'Example.md' },
    fileRenderer: { render: () => 'New note' },
    highlightRenderer: { render: (h: Highlight) => h.text + ' ^ref-' + h.id },
  }),
}));

const book = { title: 'Example', author: 'Author', id: '1', asin: 'A' };
const highlights = [
  { id: 'old', text: 'Old' },
  { id: 'new', text: 'New' },
];
const note = (yaml: string) => `---
rating: 4
${yaml}
---
Old ^ref-old
Personal notes`;

function setup(...texts: string[]) {
  const files = texts.map((text, i) =>
    Object.assign(new TFile(), { path: `Books/${i}.md`, text, extension: 'md' })
  );
  const folder = (children: (TFile | TFolder)[]): TFolder =>
    Object.assign(new TFolder(), { children });
  const books = folder(files);
  const vault = {
    read: jest.fn((file: { text: string }) => Promise.resolve(file.text)),
    getAbstractFileByPath: jest.fn((path: string) =>
      path === 'Books' ? books : files.find((file) => file.path === path)
    ),
    create: jest.fn(),
    process: jest.fn((file: { text: string }, update: (text: string) => string) => {
      file.text = update(file.text);
      return Promise.resolve(file.text);
    }),
  };
  const cache = { getFileCache: jest.fn(() => null) };
  const manager = new FileManager(
    vault as unknown as Vault,
    cache as unknown as MetadataCache
  );
  return { files, books, folder, vault, manager, cache, sync: new SyncManager(manager) };
}

it('skips non-Markdown entries and keeps the root selection shallow', async () => {
  const rootNote = Object.assign(new TFile(), { path: 'root.md', extension: 'md' });
  const ignored = Object.assign(new TFile(), { path: 'book.pdf', extension: 'pdf' });
  const { folder, books, vault } = setup(note('kindle-asin: NESTED'));
  const root = folder([rootNote, ignored, books]);
  mockFolder = '/';
  try {
    const manager = new FileManager(
      { ...vault, getRoot: () => root } as unknown as Vault,
      {
        getFileCache: () => ({ frontmatter: { 'kindle-asin': 'ROOT' } }),
      } as unknown as MetadataCache
    );
    const notes = await manager.scanForSync();
    expect(notes.map((entry) => entry.file.path)).toEqual(['root.md']);
    expect(vault.getAbstractFileByPath).not.toHaveBeenCalled();
  } finally {
    mockFolder = 'Books';
  }
});

it('updates a renamed ASIN-only note with a cold cache and preserves owner edits', async () => {
  const { files, vault, sync } = setup(note('kindle-asin: A'), note('kindle-asin: B'));
  const plan = await sync.planAmazonSync([book]);
  await sync.syncBook(book, highlights, plan.files);
  expect(vault.getAbstractFileByPath).toHaveBeenCalledWith('Books');
  expect(vault.create).not.toHaveBeenCalled();
  expect(files[0].text).toContain('rating: 4');
  expect(files[0].text).toContain('Old ^ref-old\nPersonal notes\nNew ^ref-new');
  expect(files[1].text).toEqual(note('kindle-asin: B'));
});

it('scans all scoped notes once and reads nested IDs and YAML dates', async () => {
  const legacy = note(
    'kindle-sync:\n  bookId: 1\n  title: Example\n  lastAnnotatedDate: 2021-01-01'
  );
  const { vault, files, sync, books, folder } = setup(
    ...Array<string>(1001).fill('Unrelated'),
    legacy
  );
  files[0].path = 'Books-Other/test.md';
  files[1001].path = 'Books/subfolder/old.md';
  books.children = [...files.slice(1, 1001), folder([files[1001]])];
  const dated = { ...book, lastAnnotatedDate: new Date(2021, 0, 1) };
  const index = await sync.indexVault([dated]);
  expect(index.find(book)?.book.lastAnnotatedDate).toEqual(dated.lastAnnotatedDate);
  expect(vault.read).toHaveBeenCalledTimes(1001);
});

it('leaves duplicate notes untouched and reports a per-book failure', async () => {
  const { vault, sync } = setup(note('kindle-asin: A'), note('kindle-asin: A'));
  const plan = await sync.planAmazonSync([book]);
  expect(plan.books).toEqual([book]);
  await expect(sync.syncBook(book, highlights, plan.files)).rejects.toThrow('Ambiguous');
  expect(vault.process).not.toHaveBeenCalled();
  expect(vault.create).not.toHaveBeenCalled();
});

it('never overwrites an occupied filename or adds a timestamp', async () => {
  const { vault, sync, files } = setup('Unrelated note');
  files[0].path = 'Books/Example.md';
  const plan = await sync.planAmazonSync([book]);
  await expect(sync.syncBook(book, highlights, plan.files)).rejects.toThrow('already exists');
  expect(vault.process).not.toHaveBeenCalled();
  expect(vault.create).not.toHaveBeenCalled();
});

it('retries a transient read and aborts the scan after three failed attempts', async () => {
  const { vault, manager } = setup(note('kindle-asin: A'));
  vault.read.mockRejectedValueOnce(new Error());
  expect(await manager.scanForSync()).toHaveLength(1);
  vault.read.mockClear().mockRejectedValue(new Error());
  await expect(manager.scanForSync()).rejects.toThrow('Books/0.md');
  expect(vault.read).toHaveBeenCalledTimes(3);
});

it('rejects a changed identity before diffing, and concurrent edits before writing', async () => {
  const { files, manager } = setup(note('kindle-asin: A'));
  const [file] = await manager.scanForSync();
  files[0].text = note('kindle-asin: B');
  await expect(manager.readFile(file)).rejects.toThrow('identity changed');
  files[0].text = note('kindle-asin: A');
  const text = await manager.readFile(file);
  files[0].text += '\nMy new note';
  await expect(manager.updateFile(file, book, text, 1)).rejects.toThrow('changed during sync');
  expect(files[0].text).toContain('My new note');
});

it('uses indexed metadata without opening unrelated or unchanged files', async () => {
  const { cache, vault, manager } = setup('Unrelated', note('kindle-asin: A'));
  cache.getFileCache
    .mockReturnValueOnce({})
    .mockReturnValueOnce({ frontmatter: { 'kindle-asin': 'A' } });
  const notes = await manager.scanForSync();
  expect(notes.map((n) => n.book.asin)).toEqual(['A']);
  expect(vault.read).not.toHaveBeenCalled();
});

it('does not trust conflicting nested and flat ASINs', async () => {
  const { manager } = setup(note('kindle-asin: A\nkindle-sync:\n  asin: B'));
  await expect(manager.scanForSync()).rejects.toThrow('Books/0.md');
});

it('alternates device and Amazon titles in one note without losing the ASIN or edits', async () => {
  const clippings = { title: 'Example (Kindle Edition)', author: 'Author', id: '2' };
  const { files, vault, sync } = setup(
    note('kindle-bookId: 2\nkindle-title: Example (Kindle Edition)\nkindle-author: Author')
  );
  const plan = await sync.planAmazonSync([book]);
  expect(await sync.syncBook(book, highlights, plan.files)).toBe(1);

  const incoming = [...highlights, { id: 'device', text: 'Device' }];
  const index = await sync.indexVault([clippings]);
  expect(await sync.syncBook(clippings, incoming, index)).toBe(1);

  const again = await sync.planAmazonSync([book]);
  expect(again.files.find(book)?.book).toMatchObject(book);
  expect(await sync.syncBook(book, highlights, again.files)).toBe(0);
  expect(vault.create).not.toHaveBeenCalled();
  expect(vault.process).toHaveBeenCalledTimes(2);
  expect(files[0].text).toContain('Old ^ref-old\nPersonal notes\nNew ^ref-new');
  expect(files[0].text).toContain('Device ^ref-device');
  expect(files[0].text).toContain('rating: 4');
});

it('does not rely on a stale author when matching a device title to an Amazon note', async () => {
  const clippings = { title: 'Example (Kindle Edition)', author: 'Author', id: '2' };
  const { files, vault, sync } = setup(
    note('kindle-bookId: 1\nkindle-title: Example\nkindle-author: Author\nkindle-asin: A')
  );
  const index = await sync.indexVault([clippings]);
  files[0].text = files[0].text.replace('Author', 'Another');
  await expect(sync.syncBook(clippings, highlights, index)).rejects.toThrow(
    'identity changed'
  );
  expect(vault.create).not.toHaveBeenCalled();
  expect(vault.process).not.toHaveBeenCalled();
});
