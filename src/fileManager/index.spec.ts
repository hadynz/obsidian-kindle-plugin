import { MetadataCache, TFile, Vault } from 'obsidian';

import type { Highlight } from '~/models';
import { syncCancellation } from '~/sync/syncCancellation';
import SyncManager from '~/sync/syncManager';
import { readFrontmatter } from '~/utils/frontmatter';

import { MemoryVault } from '../../tests/memoryVault';

import FileManager from './index';

jest.mock(
  'obsidian',
  () => ({
    ...jest.requireActual<typeof import('obsidian')>('obsidian'),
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
  const { files, books, folder, vault, cache } = new MemoryVault(...texts);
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
  expect(plan.files.find(book).book.id).toBeUndefined();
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

const damaged = `---
kindle-sync:
bookId: '43980 title: 'Inverting The Pyramid: The History of Soccer Tactics author: Jonathan Wilson
asin: B0CPF8DMWC
lastAnnotatedDate: '2025-11-27 bookImageUrl: 'https://m.media-amazon.com/images/I/71t+s14+QzL._SY160.jpg highlightsCount: 3
---
# My reading notes
Old ^ref-old
Personal notes`.replace(/\n/g, '\r\n');

it.each([null, { sections: [{ type: 'yaml' }] }])(
  'identifies a damaged legacy note and repairs it only on explicit migration (#407, cache %j)',
  async (metadata) => {
    const { files, cache, manager, sync, vault } = setup(damaged);
    cache.getFileCache.mockReturnValue(metadata);
    const remote = {
      ...book,
      asin: 'B0CPF8DMWC',
      title: 'Inverting The Pyramid: The History of Soccer Tactics',
      author: 'Jonathan Wilson',
      id: '43980',
      lastAnnotatedDate: new Date(2025, 10, 28),
    };
    const plan = await sync.planAmazonSync([remote]);
    expect(plan.files.find(remote)?.file).toBe(files[0]);
    await expect(sync.syncBook(remote, highlights, plan.files)).rejects.toThrow(
      'Migrate properties to new format'
    );
    expect(vault.create).not.toHaveBeenCalled();
    expect(vault.process).not.toHaveBeenCalled();
    expect(files[0].text).toBe(damaged);

    expect(await manager.migrateToFlatProperties()).toEqual({
      migrated: 1,
      failed: 0,
      errors: [],
    });
    const repaired = readFrontmatter(files[0].text);
    expect(repaired.content).toBe(damaged.slice(damaged.indexOf('# My reading notes')));
    expect(repaired.data).toEqual({
      'kindle-bookId': '43980',
      'kindle-title': 'Inverting The Pyramid: The History of Soccer Tactics',
      'kindle-author': 'Jonathan Wilson',
      'kindle-asin': remote.asin,
      'kindle-lastAnnotatedDate': '2025-11-27',
      'kindle-bookImageUrl': 'https://m.media-amazon.com/images/I/71t+s14+QzL._SY160.jpg',
      'kindle-highlightsCount': 3,
    });
    expect((await manager.migrateToFlatProperties()).migrated).toBe(0);
    const next = await sync.planAmazonSync([remote]);
    expect(await sync.syncBook(remote, highlights, next.files)).toBe(1);
    expect(vault.create).not.toHaveBeenCalled();
    expect(files[0].text).toContain('Personal notes');
    expect(files[0].text).toContain('New ^ref-new');
    expect(readFrontmatter(files[0].text).data).toMatchObject({
      'kindle-title': remote.title,
      'kindle-asin': remote.asin,
      'kindle-lastAnnotatedDate': '2025-11-28',
    });
  }
);

it('does not treat a mention in the body of an unrelated broken note as Kindle properties', async () => {
  const { cache, manager } = setup('---\ntags: [broken\n---\nNotes on kindle-sync');
  cache.getFileCache.mockReturnValue({ sections: [{ type: 'yaml' }] });
  expect(await manager.scanForSync()).toEqual([]);
  expect(await manager.migrateToFlatProperties()).toEqual({
    migrated: 0,
    failed: 0,
    errors: [],
  });
});

it('round trips a legacy title with a colon alongside new flat properties (#407)', async () => {
  const title = 'Inverting The Pyramid: The History of Soccer Tactics';
  const nested = {
    bookId: '43980',
    title,
    author: 'Jonathan Wilson',
    asin: 'B0CPF8DMWC',
    lastAnnotatedDate: '2025-11-27',
    highlightsCount: 1,
  };
  const input = note(
    "kindle-sync:\n  bookId: '43980'\n  title: >-\n    " +
      title +
      "\n  author: Jonathan Wilson\n  asin: B0CPF8DMWC\n  lastAnnotatedDate: '2025-11-27'\n  highlightsCount: 1"
  );
  const { files, sync } = setup(input);
  const remote = { id: nested.bookId, title, author: nested.author, asin: nested.asin };
  const index = await sync.indexVault([remote]);
  expect(await sync.syncBook(remote, highlights, index)).toBe(1);
  expect(readFrontmatter(files[0].text).data).toMatchObject({
    'kindle-sync': nested,
    'kindle-title': title,
    'kindle-asin': remote.asin,
    'kindle-highlightsCount': 2,
    rating: 4,
  });
});

it('leaves ambiguous legacy damage and other properties untouched', async () => {
  const originals = [
    damaged.replace('43980', '43981'),
    damaged.replace('asin:', 'kindle-asin: OTHER\nasin:'),
    damaged.replace('Jonathan Wilson', 'Jonathan Wilson author: Someone'),
    damaged.replace('highlightsCount: 3', 'highlightsCount: 3\nowner: personal'),
    damaged.replace('B0CPF8DMWC', 'broken'),
    damaged.replace('2025-11-27', '2025-11-31'),
  ];
  const { files, manager, vault } = setup(...originals);
  expect((await manager.migrateToFlatProperties()).migrated).toBe(0);
  expect(vault.process).not.toHaveBeenCalled();
  expect(files.map((f) => f.text)).toEqual(originals);
});

it('preserves newer flat fields when retiring nested Kindle properties', async () => {
  const nested = { bookId: '1', title: 'Example', author: 'Writer', highlightsCount: 1 };
  const { vault, cache, files, manager } = setup(
    note(
      'kindle-sync:\n  bookId: 1\n  title: Example\n  author: Writer\n  highlightsCount: 1\n' +
        'kindle-bookId: 1\nkindle-highlightsCount: 2\nkindle-title: Corrected'
    )
  );
  cache.getFileCache.mockReturnValue({
    frontmatter: {
      'kindle-sync': nested,
      'kindle-bookId': 1,
      'kindle-highlightsCount': 2,
      'kindle-title': 'Corrected',
    },
  });
  const result = await manager.migrateToFlatProperties();
  expect(result).toEqual({ migrated: 1, failed: 0, errors: [] });
  expect(vault.process).toHaveBeenCalledTimes(1);
  expect(files[0].text).not.toContain('kindle-sync:');
  expect(files[0].text).toContain('kindle-author: Writer');
  expect(files[0].text).toContain('kindle-highlightsCount: 2');
  expect(files[0].text).toContain('kindle-title: Corrected');
  expect(files[0].text).toContain('rating: 4');
  expect(files[0].text).toContain('Personal notes');
});

it('migrates from disk, keeps the body and skips repeat migrations with a stale cache', async () => {
  const body = '---\r\nMy own words\r\n---\r\nNo final newline';
  const input = [
    '---',
    'rating: 5',
    'kindle-asin: ""',
    'kindle-tracking: local-example',
    'kindle-sync:',
    '  asin: A',
    '  title: On disk',
    '  highlightsCount: 3',
    'kindle-highlightsCount: 0',
    '---',
    body,
  ].join('\r\n');
  const { files, cache, manager, vault } = setup(input);
  cache.getFileCache.mockReturnValue({ frontmatter: { 'kindle-sync': { title: 'Stale' } } });
  expect(await manager.migrateToFlatProperties()).toEqual({
    migrated: 1,
    failed: 0,
    errors: [],
  });
  const text = files[0].text;
  expect(text.endsWith(body)).toBe(true);
  expect(text).toContain('kindle-title: On disk');
  expect(text).toContain('kindle-asin: A');
  expect(text).toContain('kindle-highlightsCount: 0');
  expect(text).toContain('kindle-tracking: local-example');
  expect(text).toContain('rating: 5');
  expect(await manager.migrateToFlatProperties()).toEqual({
    migrated: 0,
    failed: 0,
    errors: [],
  });
  expect(vault.process).toHaveBeenCalledTimes(1);
});

it('leaves conflicts and invalid blocks alone and still migrates the next note with a cold cache', async () => {
  const originals = [
    note('kindle-sync:\n  asin: A\nkindle-asin: B'),
    note('kindle-sync:\n  bookId: 2\n  title: Example\nkindle-bookId: 3'),
    note('kindle-sync: broken'),
    note('kindle-sync:\n  asin: A\n  journal: Keep me'),
    note('kindle-sync:\n  author: Missing identity'),
  ];
  const { files, manager, vault } = setup(...originals, note('kindle-sync:\n  asin: C'));
  const result = await manager.migrateToFlatProperties();
  expect(result.failed).toBe(originals.length);
  expect(result.migrated).toBe(1);
  expect(files.slice(0, -1).map((f) => f.text)).toEqual(originals);
  expect(files[originals.length].text).toContain('kindle-asin: C');
  expect(vault.process).toHaveBeenCalledTimes(1);
});

it('refuses to overwrite an edit between reading and committing a property migration', async () => {
  const original = note('kindle-sync:\n  asin: A');
  const { files, manager, vault } = setup(original);
  vault.read.mockImplementationOnce((file) => {
    file.text += '\nNew personal note';
    return Promise.resolve(original);
  });
  const result = await manager.migrateToFlatProperties();
  expect(result).toMatchObject({ migrated: 0, failed: 1 });
  expect(result.errors[0]).toContain('changed');
  expect(files[0].text).toBe(original + '\nNew personal note');
});

it('rejects a cancelled vault callback even if a new import has started', async () => {
  const { vault, sync, files } = setup(note('kindle-asin: A'));
  const original = files[0].text;
  const first = syncCancellation.start('amazon');
  vault.process.mockImplementationOnce((file, update) => {
    syncCancellation.cancel();
    first.finish();
    syncCancellation.start('my-clippings');
    return Promise.resolve(update(file.text));
  });
  try {
    const plan = await sync.planAmazonSync([book]);
    await expect(sync.syncBook(book, highlights, plan.files)).rejects.toThrow(
      'Sync cancelled'
    );
    expect(files[0].text).toBe(original);
    expect(syncCancellation.isActive).toBe(true);
  } finally {
    syncCancellation.reset();
  }
});
