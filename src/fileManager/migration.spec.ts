import type { App, CachedMetadata, TFile } from 'obsidian';

import { withBlockIds } from '~/sync/diffManager/helpers';
import { hash } from '~/utils';

import { convert } from './conversion';
import FileManager from './index';
import { Migration, Review } from './migration';

jest.mock('obsidian', () => ({}), { virtual: true });
jest.mock('~/scraper', () => ({}));

const passage = {
  text: 'Keep this sentence.',
  id: hash('Keep this sentence.'),
  location: '21',
};
const [current] = withBlockIds([passage]);
const marker = '^ref-' + current.id;
const legacy = '^ref-' + passage.id;
const file = { path: 'Books/One.md', extension: 'md' } as TFile;
const properties =
  '---\nkindle-asin: B0001\nkindle-highlightsCount: 1\n# Reader comment\ncustom: "abc"\n---\n';
const original = properties + 'User rewrite. ' + marker + '\n\nMy journal ^ref-research\n';

function metadata(text: string) {
  const blocks = {};
  text.split('\n').forEach((value, line) => {
    const id = /\^(ref-[\da-z-]+)/.exec(value)?.[1];
    if (id) blocks[id] = { id, position: { start: { line }, end: { line } } };
  });
  return { blocks } as CachedMetadata;
}

it('preserves comments, user IDs, line endings and edited passage text', () => {
  const input = original.replace(/\n/g, '\r\n');
  const output = convert(file, input, metadata(input));
  expect(output.ids).toEqual([current.id]);
  expect(output.text.replace(/^kindle-tracking: local-[a-f0-9]+\r\n/m, '')).toBe(
    input.replace(' ' + marker, '')
  );
  expect(convert(file, output.text, metadata(input))).toBeUndefined();
});

it.each(['21-23', '[21](kindle://book?action=open&asin=B0001&location=21)'])(
  'recovers a legacy passage with location %s without changing the next sync identity',
  (location) => {
    const input = properties + passage.text + ' — location: ' + location + ' ' + legacy;
    expect(convert(file, input, metadata(input)).ids).toEqual([current.id]);
  }
);

it.each([
  properties + 'Edited. — location: 21 ' + legacy,
  properties + passage.text + ' — location: [21](kindle://book?location=99) ' + legacy,
  properties + passage.text + ' ' + legacy,
  properties + 'Personal ^ref-112',
  properties + 'Blank',
  original + marker + '\n',
  original.replace('Count: 1', 'Count: 2'),
  original.replace('kindle-asin: B0001', 'kindle-asin: B0001\nkindle-sync:\n  asin: B0002'),
])('refuses unverified, missing or ambiguous IDs and conflicting identities', (input) => {
  expect(() => convert(file, input, metadata(input))).toThrow();
});

it('leaves code examples, ordinary notes and unindexed blocks alone', () => {
  const input = properties + '```\nExample ' + marker + '\n```';
  expect(() => convert(file, input, {})).toThrow(/indexing/);
  expect(convert(file, 'Plain text ' + marker, {})).toBeUndefined();
  expect(() => convert(file, original, null)).toThrow(/indexing/);
});

it('preserves repeat and standalone identities across nested and flat properties', () => {
  const rows = withBlockIds([passage, passage, { text: '', note: 'An idea', id: '0' }]);
  const input =
    '---\nkindle-sync:\n  asin: B0001\n  highlightsCount: 3\n---\n' +
    rows.map((row) => (row.text || row.note) + ' ^ref-' + row.id).join('\n');
  const result = convert(file, input, metadata(input));
  expect(result.ids).toEqual(rows.map((row) => row.id));
  expect(result.text).not.toContain('^ref-');
});

const active = () => false;
function setup() {
  const note = { text: original };
  const journal = { path: 'Elsewhere/Journal.canvas', extension: 'canvas', text: '' };
  const disk = new Map<string, string>();
  const adapter = {
    exists: (path: string) =>
      disk.has(path) || [...disk.keys()].some((k) => k.startsWith(path + '/')),
    read: (path: string) => disk.get(path),
    write: jest.fn((path: string, data: string) => {
      disk.set(path, data);
    }),
    list: (path: string) => ({
      files: [...disk.keys()].filter((k) => k.startsWith(path + '/')),
    }),
    mkdir: jest.fn(),
  };
  const read = (target: TFile) => (target === file ? note.text : journal.text);
  const vault = {
    adapter,
    read,
    cachedRead: read,
    getFiles: () => [file, journal],
    getFileByPath: (path: string) => (path === file.path ? file : null),
    on: jest.fn<void, [string, (file: { path: string }) => void]>(),
    offref: jest.fn(),
    process: jest.fn((_file: TFile, callback: (text: string) => string) => {
      note.text = callback(note.text);
    }),
  };
  const app = {
    vault,
    metadataCache: { getFileCache: () => metadata(note.text) },
  } as unknown as App;
  const files = new FileManager(app.vault, app.metadataCache, '.config/plugins/kindle');
  jest.spyOn(files, 'markdownFiles').mockReturnValue([file]);
  const migration = () => new Migration(app, files, '.config/plugins/kindle');
  const review = () => migration().review(active);
  const apply = (rows: Review[]) => migration().apply(rows, active, jest.fn());
  const undo = () => migration().backups(active);
  return { note, journal, disk, adapter, vault, review, apply, undo, files, migration };
}

it('previews without writes, verifies tracking, and can restore exactly after a restart', async () => {
  const { note, disk, review, apply, undo, files } = setup();
  const rows = await review();
  expect(rows[0]).toMatchObject({ path: file.path, count: 1, marker: marker.slice(1) });
  expect(disk.size).toBe(0);
  expect(note.text).toBe(original);
  expect(await apply(rows)).toEqual([{ path: file.path }]);
  expect(await review()).toEqual([]);
  expect(disk.size).toBe(2);
  const tracking = /kindle-tracking: (local-\w+)/.exec(note.text)[1];
  const result = convert(file, original, metadata(original));
  await expect(
    files.tracking.read(result.book, {
      tracking,
      highlightsCount: 1,
      asin: 'B0001',
      bookId: '',
      title: '',
      author: '',
      lastAnnotatedDate: '',
      bookImageUrl: '',
    })
  ).resolves.toEqual([current.id]);
  await apply(await undo());
  expect(note.text).toBe(original);
  expect(await undo()).toEqual([]);
});

it.each(['![[One#^', '[source](One.md#%5E', '[[#^', '%23%5e'])(
  'protects references including ones added after preview (%s)',
  async (prefix) => {
    const { journal, review, apply, vault } = setup();
    const rows = await review();
    journal.text = prefix + marker.slice(1) + '|link]]';
    expect((await review())[0].reason).toMatch(/link/);
    expect((await apply(rows))[0].reason).toMatch(/link/);
    expect(vault.process).not.toHaveBeenCalled();
  }
);

it.each(['backup', 'tracking', 'edit', 'late link'])(
  'keeps the note safe during a failed write or concurrent change (%s)',
  async (problem) => {
    const { note, disk, adapter, review, apply, vault } = setup();
    const rows = await review();
    adapter.write.mockImplementation((path, data) => {
      if (problem === 'edit') note.text = 'changed';
      if (problem === 'late link') {
        const invalidate = vault.on.mock.calls[0][1];
        invalidate({ path: 'Journal.md' });
      }
      disk.set(path, path.includes(problem) ? 'incomplete' : data);
    });
    expect((await apply(rows))[0].reason).toBeTruthy();
    expect(note.text).toBe(problem === 'edit' ? 'changed' : original);
    expect(vault.offref).toHaveBeenCalledTimes(3);
  }
);

it.each(['edit', 'corruption'])(
  'refuses restore after %s, even between review and apply',
  async (problem) => {
    const { note, disk, review, apply, undo } = setup();
    await apply(await review());
    const rows = await undo();
    if (problem === 'edit') note.text += 'New journal entry';
    else disk.set(rows[0].backup, '{}');
    const latest = note.text;
    expect((await apply(rows))[0].reason).toBeTruthy();
    expect(note.text).toBe(latest);
    expect((await undo())[0].reason).toBeTruthy();
  }
);

it('does not write when the preview expires or the user closes the dialog', async () => {
  const { note, review, apply, migration, vault, adapter } = setup();
  const rows = await review();
  await migration().apply(rows, () => true, jest.fn());
  note.text += 'Edit since preview';
  expect((await apply(rows))[0].reason).toMatch(/changed/);
  expect(vault.process).not.toHaveBeenCalled();
  expect(adapter.write).not.toHaveBeenCalled();
});
