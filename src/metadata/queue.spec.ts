import type { App, TFile } from 'obsidian';

import type { KindleFile } from '~/models';
import { syncCancellation } from '~/sync/syncCancellation';

import type { Lookup } from './catalogue';
import { metadataOptions } from './options';
import { MetadataQueue, Progress } from './queue';

const config = {
  metadata: metadataOptions(null),
  amazonRegion: 'global' as const,
  highlightsFolder: '/',
  ignoredBooks: [],
};
const match = { value: { genres: ['History'] }, failed: false };

function setup(...titles: string[]) {
  let saved: unknown;
  const files = titles.map(
    (title, id) =>
      ({
        file: { path: title + '.md', stat: { ctime: 1 } },
        book: { id: String(id), title, author: 'Writer' },
      } as KindleFile)
  );
  const texts = files.map(
    ({ book }) =>
      '---\nkindle-title: ' +
      book.title +
      '\nkindle-author: Writer\nkindle-bookId: ' +
      book.id +
      '\n---\nBody'
  );
  const i = (f: TFile) => files.findIndex((n) => n.file === f);
  const process = jest.fn((f: TFile, write: (s: string) => string) => {
    texts[i(f)] = write(texts[i(f)]);
    return Promise.resolve();
  });
  const app = {
    loadLocalStorage: () => saved,
    saveLocalStorage: (_key: string, data: unknown) => {
      saved = JSON.parse(JSON.stringify(data)) as unknown;
    },
    vault: {
      read: (f: TFile) => Promise.resolve(texts[i(f)]),
      process,
      getFileByPath: (path: string) => files.find((n) => n.file.path === path)?.file,
    },
  } as unknown as App;
  const lookup = jest.fn<Promise<Lookup>, []>().mockResolvedValue(match);
  let status: Progress;
  const make = () => {
    const q = new MetadataQueue(
      app,
      () => files,
      { lookup, clear: jest.fn() },
      (p) => (status = p)
    );
    q.configure(config);
    return q;
  };
  return { lookup, files, process, texts, make, queue: make(), status: () => status };
}
async function tick(ms = 350) {
  jest.advanceTimersByTime(ms);
  for (let n = 0; n < 30; n++) await Promise.resolve();
}
beforeEach(() => {
  jest.useFakeTimers('modern');
});
afterEach(() => {
  jest.useRealTimers();
  syncCancellation.reset();
});

it('starts only after sync, resumes interrupted work and caches matches and no matches', async () => {
  const { make, queue, lookup, texts, status } = setup('A', 'B', 'C');
  await tick();
  expect(lookup).not.toHaveBeenCalled();
  lookup
    .mockResolvedValueOnce(match)
    .mockResolvedValueOnce({ failed: false })
    .mockReturnValueOnce(new Promise(() => undefined));
  queue.schedule();
  await tick();
  expect(status()).toMatchObject({ total: 3, completed: 2, title: 'C', unmatched: ['B'] });
  queue.stop();
  const next = make();
  await tick();
  expect(lookup).toHaveBeenCalledTimes(4);
  expect(status().completed).toBe(3);
  expect(texts[2]).toContain('History');
  next.schedule();
  await tick();
  expect(lookup).toHaveBeenCalledTimes(4);
});

it('respects pause across restarts and stops work on provider or destination change', async () => {
  const { queue, make, lookup, process } = setup('A');
  let resolve!: (result: Lookup) => void;
  lookup.mockReturnValueOnce(new Promise((done) => (resolve = done)));
  queue.schedule();
  await tick();
  queue.pause(true);
  resolve(match);
  await tick();
  expect(process).not.toHaveBeenCalled();
  queue.stop();
  const next = make();
  await tick();
  expect(lookup).toHaveBeenCalledTimes(1);
  next.pause(false);
  next.configure({ ...config, highlightsFolder: 'Elsewhere' });
  await tick();
  expect(process).not.toHaveBeenCalled();
  next.configure({ ...config, metadata: { ...config.metadata, apple: false } });
  await tick();
  expect(lookup).toHaveBeenCalledTimes(2);
});

it('retries network failures with backoff, then lets the user retry only failures', async () => {
  const { queue, lookup, status } = setup('A', 'B');
  lookup.mockResolvedValueOnce(match).mockResolvedValue({ failed: true });
  queue.refresh();
  await tick(0);
  await tick(14999);
  expect(lookup).toHaveBeenCalledTimes(2);
  await tick(1);
  await tick(30000);
  expect(status()).toMatchObject({ failed: ['B'], completed: 2 });
  lookup.mockResolvedValue(match);
  queue.refresh(true);
  await tick();
  expect(lookup).toHaveBeenCalledTimes(5);
  expect(status().failed).toEqual([]);
});

it('yields to highlight sync, skips ignored notes, and protects a note replaced during lookup', async () => {
  const { queue, lookup, process, texts, status } = setup('A', 'B');
  queue.configure({ ...config, ignoredBooks: ['B'] });
  const task = syncCancellation.start('amazon');
  queue.schedule();
  await tick();
  expect(lookup).not.toHaveBeenCalled();
  task.finish();
  texts[0] = texts[0].replace('title: A', 'title: Other');
  await tick();
  expect(status()).toMatchObject({ total: 1, failed: ['A'] });
  expect(process).not.toHaveBeenCalled();
});

it('does not rewrite unchanged notes and skips local files with only Amazon enabled', async () => {
  const { queue, lookup, process } = setup('A');
  queue.refresh();
  await tick();
  queue.refresh();
  await tick();
  expect(process).toHaveBeenCalledTimes(1);
  queue.configure({ ...config, metadata: metadataOptions({}) });
  await tick();
  expect(lookup).toHaveBeenCalledTimes(2);
});

it('never applies a delayed result after unloading', async () => {
  const { queue, process } = setup('A');
  queue.refresh();
  queue.stop();
  await tick();
  expect(process).not.toHaveBeenCalled();
});

it('does not count a provider link alone as a library match', async () => {
  const { queue, lookup, status, process } = setup('A');
  lookup.mockResolvedValue({
    value: { appleBooksUrl: 'https://books.apple.com/' },
    failed: false,
  });
  queue.refresh();
  await tick();
  expect(status()).toMatchObject({ completed: 1, unmatched: ['A'] });
  expect(process).not.toHaveBeenCalled();
});

it('only requests Amazon product pages for valid ASINs from existing notes', async () => {
  const { queue, files, lookup } = setup('A', 'B');
  files[0].book.asin = 'B012345678';
  files[1].book.asin = 'invalid/id';
  lookup.mockResolvedValue({ failed: false });
  queue.configure({ ...config, metadata: metadataOptions({}) });
  await tick();
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(lookup).toHaveBeenCalledWith(
    files[0].book,
    'global',
    { apple: false, amazon: true },
    expect.any(Function)
  );
});
