import { type MetadataCache, TFile, TFolder, type Vault } from 'obsidian';

import type { Book, Highlight } from '~/models';
import { settingsStore } from '~/store';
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
jest.mock('~/scraper', () => ({}));

const book: Book = { title: 'A Book', author: 'Jo Reader', id: '34', asin: 'B123' };
const passage: Highlight = { text: 'A private passage', id: '12', location: '40' };
const earlier: Highlight = { text: 'Chapter one', id: '14', location: '2' };
const note: Highlight = { text: '', note: 'Private standalone note', id: '15', location: '5' };

function setup() {
  const snapshots = new Map<string, string>();
  const records: { path: string; text: string }[] = [];
  const adapter = {
    exists: (path: string) => Promise.resolve(snapshots.has(path)),
    mkdir: jest.fn(),
    read: jest.fn((path: string) => Promise.resolve(snapshots.get(path))),
    write: jest.fn((path: string, data: string) => {
      snapshots.set(path, data);
      return Promise.resolve();
    }),
  };
  const folder = Object.assign(new TFolder(), { children: records });
  const vault = {
    adapter,
    getAbstractFileByPath: (path: string) =>
      path === 'Books' ? folder : records.find((file) => file.path === path),
    read: (file: { text: string }) => Promise.resolve(file.text),
    create: jest.fn((path: string, text: string) => {
      records.push(Object.assign(new TFile(), { path, text, extension: 'md' }));
      return Promise.resolve();
    }),
    process: jest.fn((file: { text: string }, update: (text: string) => string) => {
      file.text = update(file.text);
      return Promise.resolve();
    }),
  };
  const cache = { getFileCache: jest.fn(() => null) };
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
