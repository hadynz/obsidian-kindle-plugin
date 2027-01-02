import { type MetadataCache, TFile, type Vault } from 'obsidian';
import { get } from 'svelte/store';

import type { Book, Highlight } from '~/models';
import { settingsStore } from '~/store';
import { SyncRun } from '~/sync/outcomes';
import SyncManager from '~/sync/syncManager';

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
jest.mock('~/scraper', () => ({}));

const book: Book = { title: 'A Book', author: 'Jo Reader', id: '34', asin: 'B123' };
const passage: Highlight = { text: 'A private passage', id: '12', location: '40' };
const earlier: Highlight = { text: 'Chapter one', id: '14', location: '2' };
const note: Highlight = { text: '', note: 'Private standalone note', id: '15', location: '5' };

function setup() {
  const { files: records, snapshots, adapter, vault, cache } = new MemoryVault();
  // Construct a new manager for each import so no in-memory state can mask a lost write.
  const manager = () =>
    new SyncManager(
      new FileManager(
        vault as unknown as Vault,
        cache as unknown as MetadataCache,
        '.custom/plugins/kindle'
      )
    );
  const sync = async (highlights: Highlight[], incoming = book) => {
    const controller = manager();
    return controller.syncBook(incoming, highlights, await controller.indexVault([incoming]));
  };
  return { snapshots, records, adapter, vault, manager, sync };
}

beforeEach(() => {
  settingsStore.actions.setHighlightsFolder('Books');
  settingsStore.actions.setIncludeBlockIds(false);
  settingsStore.actions.setDownloadBookMetadata(false);
  settingsStore.actions.setHighlightTemplate(undefined);
  settingsStore.actions.setFileTemplate(undefined);
});

it('tracks repeats, standalone notes and partial exports without storing their text', async () => {
  const { sync, snapshots, records, adapter, vault } = setup();
  const rows = [passage, passage, { ...passage, location: '50' }, note];
  expect(await sync(rows)).toBe(4);
  expect(records[0].text).toContain(note.note);
  expect(records[0].text).not.toContain('^ref-');
  expect(records[0].text).toContain('kindle-highlightsCount: 4');
  expect([...snapshots.keys()][0]).toMatch(/^\.custom\/plugins\/kindle\/tracking\/local-/);
  expect([...snapshots.values()][0]).not.toMatch(/private|reader|a book/i);
  records[0].path = 'Books/Personal.md';
  records[0].text =
    records[0].text.replace(passage.text, 'User rewrite') + '\nJournal entry\n';
  const edited = records[0].text;
  expect(await sync(rows)).toBe(0);
  expect(records[0].text).toBe(edited);
  expect(vault.process).not.toHaveBeenCalled();
  expect(adapter.write).toHaveBeenCalledTimes(1);

  settingsStore.actions.setIncludeBlockIds(true);
  expect(await sync([earlier])).toBe(1);
  expect(records).toHaveLength(1);
  expect(records[0].text).toContain('kindle-highlightsCount: 5');
  expect(records[0].text).toContain('User rewrite');
  expect(records[0].text.indexOf(earlier.text)).toBeGreaterThan(
    records[0].text.indexOf('Journal entry')
  );
  expect(records[0].text).not.toContain('^ref-');
  expect(await sync([earlier, ...rows])).toBe(0);
});

describe('reading order without block IDs', () => {
  const middle = { ...passage, location: '70-72', note: 'An attached note' };
  const later = { ...passage, location: '120', text: 'Later passage' };
  const between = { ...earlier, location: '90', text: 'Between passages' };

  it.each([book, { ...book, asin: undefined }])(
    'matches a fresh import across multiple updates and keeps personal properties (%#)',
    async (source) => {
      const { sync, records, vault } = setup();
      await sync([middle, later], source);
      records[0].text = records[0].text.replace('---\n', '---\nstatus: reading\n');
      settingsStore.actions.setIncludeBlockIds(true);
      expect(await sync([earlier, middle, between, later], source)).toBe(2);
      const all = [earlier, note, middle, between, later];
      expect(await sync(all, source)).toBe(1);
      expect(await sync(all, source)).toBe(0);
      expect(vault.process).toHaveBeenCalledTimes(2);
      settingsStore.actions.setIncludeBlockIds(false);
      const fresh = setup();
      await fresh.sync(all, source);
      expect(records[0].text).toContain('status: reading');
      expect(records[0].text.replace('status: reading\n', '')).toBe(fresh.records[0].text);
    }
  );

  it('repairs previously appended passages on a complete update, preserving repeats', async () => {
    const { sync, records } = setup();
    await sync([middle, middle, later]);
    expect(await sync([earlier])).toBe(1);
    expect(records[0].text.indexOf(earlier.text)).toBeGreaterThan(
      records[0].text.indexOf(later.text)
    );
    const all = [earlier, middle, middle, between, later];
    expect(await sync(all)).toBe(1);
    const fresh = setup();
    await fresh.sync(all);
    expect(records[0].text).toBe(fresh.records[0].text);
  });

  it('keeps custom template text around the highlights', async () => {
    settingsStore.actions.setFileTemplate('# {{ title }}\n{{ highlights }}\n## Reflections');
    settingsStore.actions.setHighlightTemplate('> {{ text }}\n{{ note }}');
    const { sync, records } = setup();
    await sync([middle]);
    await sync([middle, later]);
    await sync([earlier, middle, later]);
    expect(records[0].text).toContain(
      '> Chapter one\n\n> A private passage\nAn attached note\n> Later passage\n\n## Reflections'
    );
  });

  it('orders numeric locations even when the source is unsorted and keeps ties stable', async () => {
    const { sync, records } = setup();
    await sync([later]);
    const tied = { ...middle, text: 'Another passage' };
    await sync([later, middle, earlier, tied]);
    const fresh = setup();
    await fresh.sync([earlier, middle, tied, later]);
    expect(records[0].text).toBe(fresh.records[0].text);
  });

  it('does not mistake a matching title for a missing highlights section', async () => {
    settingsStore.actions.setFileTemplate('# {{ title }}');
    settingsStore.actions.setHighlightTemplate('{{ text }}');
    const { sync, records } = setup();
    const title = { ...passage, text: book.title };
    await sync([title]);
    await sync([earlier, title]);
    expect(records[0].text).toContain('# A Book\nChapter one');
  });

  it.each(['rewrite', 'deletion', 'journal', 'template', 'changed annotation', 'no location'])(
    'only appends when there is a %s',
    async (reason) => {
      const { sync, records } = setup();
      const existing = reason === 'no location' ? { ...middle, location: undefined } : middle;
      await sync([existing, later]);
      if (reason === 'rewrite')
        records[0].text = records[0].text.replace(middle.text, 'My version');
      if (reason === 'deletion') records[0].text = records[0].text.replace(later.text, '');
      if (reason === 'journal') records[0].text += '\nJournal entry';
      if (reason === 'template') settingsStore.actions.setHighlightTemplate('> {{ text }}');
      const original = records[0].text.split('## Highlights')[1];
      const rows = [
        earlier,
        reason === 'changed annotation' ? { ...existing, note: 'Updated' } : existing,
        later,
      ];
      expect(await sync(rows)).toBe(1);
      const body = records[0].text.split('## Highlights')[1];
      expect(body.startsWith(original + '\n')).toBe(true);
      expect(body.slice(original.length)).toContain(earlier.text);
      expect(await sync(rows)).toBe(0);
    }
  );
});

it('keeps inline books in reading order when the new-book setting is off', async () => {
  const { sync, records, snapshots } = setup();
  settingsStore.actions.setIncludeBlockIds(true);
  await sync([passage]);
  settingsStore.actions.setIncludeBlockIds(false);
  await sync([earlier, passage]);
  expect(records[0].text.match(/\^ref-/g)).toHaveLength(2);
  expect(records[0].text.indexOf(earlier.text)).toBeLessThan(
    records[0].text.indexOf(passage.text)
  );
  expect(snapshots.size).toBe(0);
});

it('shares clean notes between clippings, Amazon and a direct resync', async () => {
  const { sync, records, manager } = setup();
  const device = { ...book, asin: undefined };
  await sync([{ ...passage, location: '40-42' }], device);
  expect(await sync([passage, note])).toBe(1);
  expect(records[0].text).toContain('kindle-asin: B123');
  expect(await sync([passage], device)).toBe(0);
  const controller = manager();
  const file = (await controller.indexVault([book])).find(book);
  expect(await controller.resyncBook(file, book, [earlier, passage, note])).toHaveLength(1);
  expect(await controller.resyncBook(file, book, [earlier, passage, note])).toHaveLength(0);
  expect(records).toHaveLength(1);
  expect(records[0].text).not.toContain('^ref-');
});

it.each(['missing', 'corrupt', 'wrong list', 'wrong count', 'removed key', 'invalid key'])(
  'leaves a note untouched when history is %s',
  async (problem) => {
    const { sync, records, snapshots, vault, adapter } = setup();
    await sync([passage]);
    const [path] = snapshots.keys();
    if (problem === 'missing') snapshots.clear();
    if (problem === 'corrupt') snapshots.set(path, '{');
    if (problem === 'wrong list') snapshots.set(path, '["different"]');
    if (problem === 'wrong count')
      records[0].text = records[0].text.replace('highlightsCount: 1', 'highlightsCount: 2');
    if (problem === 'removed key')
      records[0].text = records[0].text.replace(/^kindle-tracking: .*\n/m, '');
    if (problem === 'invalid key')
      records[0].text = records[0].text.replace(/local-[a-f0-9]+/, '../other');
    adapter.read.mockClear();
    const original = records[0].text;
    await expect(sync([passage, earlier])).rejects.toThrow(/import history/i);
    expect(vault.process).not.toHaveBeenCalled();
    expect(records[0].text).toBe(original);
    if (problem === 'invalid key') expect(adapter.read).not.toHaveBeenCalled();
  }
);

it('stages history before writing and leaves the original revision valid after a failed note write', async () => {
  const { sync, records, vault, adapter } = setup();
  adapter.write.mockRejectedValueOnce(Error('Disk full'));
  await expect(sync([passage])).rejects.toThrow('Could not save import history');
  expect(vault.create).not.toHaveBeenCalled();
  expect(await sync([passage])).toBe(1);
  const saved = records[0].text;
  adapter.write.mockRejectedValueOnce(Error('Disk full'));
  await expect(sync([passage, earlier])).rejects.toThrow('Could not save import history');
  expect(vault.process).not.toHaveBeenCalled();
  vault.process.mockRejectedValueOnce(Error('Note locked'));
  await expect(sync([passage, earlier])).rejects.toThrow('Note locked');
  expect(records[0].text).toBe(saved);
  expect(await sync([passage, earlier])).toBe(1);
  expect(await sync([passage, earlier])).toBe(0);
});

it('recovers from an interrupted snapshot without committing the failed import', async () => {
  const { sync, records, snapshots, adapter } = setup();
  adapter.write.mockImplementationOnce((path) => {
    snapshots.set(path, '[');
    return Promise.resolve();
  });
  await expect(sync([passage])).rejects.toThrow('Could not save import history');
  expect(records).toHaveLength(0);
  expect(await sync([passage])).toBe(1);
  expect(await sync([passage])).toBe(0);
});

it('preserves concurrent edits while staging a new revision', async () => {
  const { sync, records, snapshots, adapter } = setup();
  await sync([passage]);
  adapter.write.mockImplementationOnce((path, contents) => {
    records[0].text += 'User edit during sync';
    snapshots.set(path, contents);
    return Promise.resolve();
  });
  await expect(sync([passage, earlier])).rejects.toThrow('changed during sync');
  expect(records[0].text).toContain('User edit during sync');
  expect(records[0].text).not.toContain(earlier.text);
  expect(await sync([passage, earlier])).toBe(1);
  expect(await sync([passage, earlier])).toBe(0);
});

it('retains literal reference-like text and custom formatting in clean mode', async () => {
  const { sync, records } = setup();
  settingsStore.actions.setHighlightTemplate('> {{ text }}\n{{ note }}\n');
  await sync([{ ...passage, text: 'Literal ^ref-77' }, note]);
  expect(records[0].text).toContain('> Literal ^ref-77');
  expect(records[0].text.match(/\^ref-/g)).toHaveLength(1);
  expect(records[0].text).toContain(note.note);
});

describe('duplicate prevention', () => {
  const device = { ...book, asin: undefined, title: 'Local copy', id: '71' };
  const cloud = { ...book, title: 'The unabridged volume' };
  const located = [passage, earlier];

  it.each([true, false])(
    'protects a differently titled book in both directions (inline %s)',
    async (inline) => {
      settingsStore.actions.setIncludeBlockIds(inline);
      for (const [existing, incoming] of [
        [device, cloud],
        [cloud, device],
      ]) {
        const { sync, records, vault, adapter } = setup();
        await sync(located, existing);
        const saved = records[0].text;
        adapter.write.mockClear();
        vault.create.mockClear();
        await expect(
          sync([{ ...passage, location: '40-45' }, earlier, note], incoming)
        ).rejects.toMatchObject({
          reason: 'overlap',
          candidates: [{ file: { path: records[0].path } }],
        });
        expect(records).toHaveLength(1);
        expect(records[0].text).toBe(saved);
        expect(vault.process).not.toHaveBeenCalled();
        expect(vault.create).not.toHaveBeenCalled();
        expect(adapter.write).not.toHaveBeenCalled();
      }
    }
  );

  it('holds a possible subtitle variant without reading unrelated tracking or writing files', async () => {
    const { sync, manager, records, vault, adapter } = setup();
    await sync([passage], device);
    adapter.read.mockClear();
    const incoming = { ...cloud, title: 'Local copy: A Memoir' };
    const plan = await manager().planAmazonSync([incoming]);
    expect(plan.books).toEqual([incoming]);
    await expect(sync([earlier], incoming)).rejects.toMatchObject({ reason: 'title' });
    expect(vault.process).not.toHaveBeenCalled();
    expect(adapter.read).not.toHaveBeenCalled();
    expect(records).toHaveLength(1);
  });

  it.each([
    [passage, passage],
    [passage, note],
    [passage, { ...earlier, location: '10' }],
    [passage, { ...earlier, text: 'Different words' }],
  ])('requires two matching passages at distinct locations (%#)', async (first, second) => {
    const { sync, records } = setup();
    await sync([passage, passage, note, earlier], device);
    expect(await sync([first, second], cloud)).toBe(2);
    expect(records).toHaveLength(2);
  });

  it('does not compare a just-promoted device note to a different ASIN in the same run', async () => {
    const { sync, manager, records } = setup();
    await sync([passage], device);
    const first = { ...device, asin: 'A1' };
    const second = { ...cloud, asin: 'A2' };
    const controller = manager();
    const index = await controller.indexVault([first, second]);
    expect(await controller.syncBook(first, located, index)).toBe(1);
    expect(await controller.syncBook(second, located, index)).toBe(2);
    expect(records).toHaveLength(2);
    expect(records[0].text).toContain('kindle-asin: A1');
    expect(records[1].text).toContain('kindle-asin: A2');
  });

  it('never consults tracking from a different author or another Amazon edition', async () => {
    const { sync, adapter, records } = setup();
    await sync(located, cloud);
    await sync(located, { ...device, author: 'Other Author' });
    await sync(located, { ...cloud, asin: 'B999', title: 'Another ASIN' });
    expect(adapter.read).toHaveBeenCalledTimes(3); // one verification per new snapshot
    expect(records).toHaveLength(3);
  });

  it('keeps same-title device books separate after a restart in either import order', async () => {
    const { sync, records } = setup();
    const other = { ...device, author: 'Morgan Jones' };
    await sync([passage], device);
    await sync([earlier], other);
    expect(await sync([earlier], other)).toBe(0);
    expect(await sync([passage], device)).toBe(0);
    expect(records).toHaveLength(2);
    expect(records[0].text).not.toContain(earlier.text);
    expect(records[1].text).not.toContain(passage.text);
  });
});

it('records the real note path for creation, a cached date and a renamed note', async () => {
  const { manager, records } = setup();
  const controller = manager();
  const title = { ...book, lastAnnotatedDate: new Date(2020, 0, 15) };
  const first = new SyncRun('amazon', 'Books');
  const row = first.record(title);
  await controller.syncBook(title, [passage], await controller.indexVault([title]), row);
  expect(row.destination).toEqual({ path: records[0].path, via: 'created' });
  records[0].path = 'Books/My edits.md';
  const run = new SyncRun('amazon', 'Books');
  const ignored = { ...title, title: 'Excluded', asin: 'IGNORE' };
  run.record(title);
  run.record(ignored);
  settingsStore.actions.setIgnoredBooks(['Excluded']);
  try {
    const { books } = await controller.planAmazonSync([ignored, title], run);
    expect(books).toEqual([]);
    expect(run.results.get(ignored).status).toBe('ignored');
    expect(run.results.get(title)).toMatchObject({
      status: 'unchanged',
      destination: { path: records[0].path, via: 'asin' },
    });
    expect(run.results.get(title).found).toBeUndefined();
    expect(run.results.get(title).reason).toContain('skipped');
  } finally {
    settingsStore.actions.setIgnoredBooks([]);
  }
});

describe('reviewing book matches', () => {
  const cloud = { ...book, title: 'A Book: A Memoir' };
  const device = { ...book, asin: undefined };
  const saved = () => get(settingsStore).bookMatches;
  beforeEach(() => settingsStore.store.update((s) => ({ ...s, bookMatches: [] })));

  async function pending(controller: SyncManager, incoming: Book) {
    const index = await controller.indexVault([incoming]);
    const result = index.match(incoming);
    if (result.kind !== 'review') throw Error('Expected review, got ' + result.kind);
    return {
      book: incoming,
      highlights: [passage, earlier],
      candidates: result.candidates,
      folder: 'Books',
    };
  }

  it.each([true, false])(
    'links clippings to a renamed note and keeps its mode (inline %s)',
    async (inline) => {
      const { sync, records, manager, vault } = setup();
      settingsStore.actions.setIncludeBlockIds(inline);
      await sync([passage], cloud);
      records[0].text += '\nPersonal entry\n';
      const controller = manager();
      const match = await pending(controller, device);
      const target = await controller.compareMatch(match, match.candidates[0]);
      expect(target).toMatchObject({ count: 1, added: 1 });
      expect(vault.process).not.toHaveBeenCalled();
      expect(await controller.applyMatches([{ match, target, remember: true }])).toMatchObject(
        [{ match, added: 1, destination: { path: records[0].path, via: 'chosen' } }]
      );
      expect(saved()).toHaveLength(1);
      expect(JSON.stringify(saved())).not.toContain(passage.text);
      expect(records[0].text.includes('^ref-')).toBe(inline);
      expect(records[0].text).toContain('Personal entry');
      expect(records[0].text).toContain('kindle-asin: B123');
      records[0].path = 'Books/Moved.md';
      expect(await sync(match.highlights, device)).toBe(0);
      expect(await sync([...match.highlights, note], device)).toBe(1);
      expect(records).toHaveLength(1);
      settingsStore.actions.setBookMatch(saved()[0], true);
      expect(saved()).toEqual([]);
      await pending(manager(), device);
    }
  );

  it('keeps a one-time Amazon import out of settings and preserves device identity', async () => {
    const { sync, records, manager, vault } = setup();
    await sync([passage], device);
    const controller = manager();
    const match = await pending(controller, cloud);
    const target = await controller.compareMatch(match, match.candidates[0]);
    expect(await controller.applyMatches([{ match, target, remember: false }])).toMatchObject([
      { match, added: 1 },
    ]);
    expect(saved()).toEqual([]);
    expect(records[0].text).not.toContain('kindle-asin: B123');
    const again = await pending(controller, cloud);
    const noop = await controller.compareMatch(again, again.candidates[0]);
    expect(
      await controller.applyMatches([{ match: again, target: noop, remember: true }])
    ).toMatchObject([{ match: again, added: 0 }]);
    expect(vault.process).toHaveBeenCalledTimes(1);
    expect(await sync([...match.highlights, note], cloud)).toBe(1);
    expect(await sync(match.highlights, device)).toBe(0);
    expect(records).toHaveLength(1);
    expect(get(settingsStore).amazonChecks.B123).toBeNull();
  });

  it.each(['edit', 'move', 'delete', 'folder', 'write failure'])(
    'rejects a stale or failed choice after %s',
    async (change) => {
      const { sync, records, manager, vault } = setup();
      await sync([passage], cloud);
      const controller = manager();
      const match = await pending(controller, device);
      const target = await controller.compareMatch(match, match.candidates[0]);
      if (change === 'edit') records[0].text += 'My edit';
      if (change === 'move') records[0].path = 'Books/Other.md';
      if (change === 'delete') records.pop();
      if (change === 'folder') settingsStore.actions.setHighlightsFolder('Other');
      if (change === 'write failure') vault.process.mockRejectedValueOnce(Error('Disk full'));
      const before = records[0]?.text;
      const [result] = await controller.applyMatches([{ match, target, remember: true }]);
      expect(result.error).toBeTruthy();
      expect(saved()).toEqual([]);
      expect(records[0]?.text).toEqual(before);
    }
  );

  it('rejects a separate import when this book was created since review', async () => {
    const { sync, records, manager } = setup();
    await sync([passage], cloud);
    const controller = manager();
    const match = await pending(controller, device);
    expect(await controller.applyMatches([{ match, remember: false }])).toMatchObject([
      { match, added: 2 },
    ]);
    const [retry] = await controller.applyMatches([{ match, remember: true }]);
    expect(retry.error).toMatch(/appeared/);
    expect(records).toHaveLength(2);
    expect(saved()).toEqual([]);
  });

  it('prevents competing Amazon editions from claiming a device note', async () => {
    const { sync, records, manager } = setup();
    await sync([passage], device);
    const controller = manager();
    const first = await pending(controller, cloud);
    const second = await pending(controller, { ...cloud, asin: 'OTHER' });
    const target = await controller.compareMatch(first, first.candidates[0]);
    await controller.applyMatches([{ match: first, target, remember: true }]);
    await expect(controller.compareMatch(second, second.candidates[0])).rejects.toThrow(
      /another Amazon edition/
    );
    expect(saved()).toHaveLength(1);
    expect(records).toHaveLength(1);
  });

  it('does not guess another copy if the selected one disappears', async () => {
    const { sync, records, manager } = setup();
    await sync([passage], cloud);
    records.push(Object.assign(new TFile(), records[0], { path: 'Books/Copy.md' }));
    const controller = manager();
    const match = await pending(controller, cloud);
    const target = await controller.compareMatch(match, match.candidates[1]);
    expect(await controller.applyMatches([{ match, target, remember: true }])).toMatchObject([
      { match, added: 1 },
    ]);
    expect(records[0].text).not.toContain(earlier.text);
    expect(records[1].text).toContain(earlier.text);
    expect(await sync(match.highlights, cloud)).toBe(0);
    records.pop();
    await pending(manager(), cloud);
  });

  it('uses an unused filename for a separate book and reuses it on the next import', async () => {
    const { sync, records, manager } = setup();
    await sync([passage], cloud);
    const original = records[0].text;
    records[0].path = 'Books/Books/Jo Reader – A Book.md';
    const controller = manager();
    const match = await pending(controller, device);
    expect(await controller.applyMatches([{ match, remember: true }])).toMatchObject([
      { match, added: 2 },
    ]);
    expect(records[0].text).toEqual(original);
    expect(records[1].path).toBe('Books/Books/Jo Reader – A Book (2).md');
    expect(await sync(match.highlights, device)).toBe(0);
    expect(records).toHaveLength(2);
  });
});

it.each([true, false])(
  'preserves a personal paragraph between leading horizontal rules with inline IDs %s',
  async (inline) => {
    settingsStore.actions.setIncludeBlockIds(inline);
    const { sync, records } = setup();
    await sync([passage]);
    const personal = '---\nPrivate paragraph\n---\n';
    records[0].text = records[0].text.replace('\n---\n', '\n---\n' + personal);
    expect(records[0].text).toContain(personal);
    expect(await sync([passage, earlier])).toBe(1);
    expect(records[0].text).toContain(personal);
    expect(records[0].text).toContain(earlier.text);
    expect(await sync([passage, earlier])).toBe(0);
  }
);

it('keeps a library-only note and personal edits when the first highlight arrives', async () => {
  const { sync, records, manager } = setup();
  const incoming: Book = { ...book, amazonSource: 'library' };
  await sync([]);
  expect(records).toHaveLength(0);
  await sync([], incoming);
  expect(records).toHaveLength(1);
  expect(records[0].text).toContain('kindle-highlightsCount: 0');
  records[0].text += '\nMy reading log\n';
  const original = records[0].text;
  expect((await manager().planAmazonSync([incoming])).books).toHaveLength(0);
  expect(records[0].text).toBe(original);
  expect(await sync([passage])).toBe(1);
  expect(await sync([passage])).toBe(0);
  expect(records).toHaveLength(1);
  expect(records[0].text).toContain('My reading log');
  expect(records[0].text).toContain('kindle-highlightsCount: 1');
});

it('does not mistake unavailable annotations for a book with no highlights', async () => {
  const { manager, records } = setup();
  const incoming: Book = { ...book, amazonSource: 'both' };
  const session = manager();
  const run = new SyncRun('amazon', 'Books');
  const outcome = run.record(incoming);
  outcome.unavailable = 1;
  await session.syncBook(incoming, [], await session.indexVault([incoming]), outcome);
  expect(records).toHaveLength(0);
});
