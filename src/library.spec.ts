import { App, Notice, parseYaml } from 'obsidian';
import { get } from 'svelte/store';

import { settingsStore } from '~/store';

import { getOrCreateLibrary, setupLibrary } from './library';

jest.mock('obsidian', () => ({
  ...jest.requireActual<typeof import('obsidian')>('obsidian'),
  Notice: jest.fn(),
  normalizePath: (path: string) => path.replace(/^\/+/, ''),
  requireApiVersion: () => true,
}));

function vault(handler: string | null = 'bases') {
  const create = jest.fn().mockResolvedValue({ path: 'Kindle Library.base' });
  const getFileByPath = jest.fn().mockReturnValue(null);
  const app = {
    vault: { create, getFileByPath },
    viewRegistry: { getTypeByExtension: () => handler },
  } as unknown as App;
  return { app, create, getFileByPath };
}

beforeEach(() => {
  jest.clearAllMocks();
  settingsStore.store.update((s) => ({ ...s, createLibraryOnFirstBook: true }));
});

it('creates one standalone Base for concurrent saves and leaves a deleted library alone', async () => {
  const { app, create } = vault();
  await Promise.all([setupLibrary(app, 'Books'), setupLibrary(app, 'Books')]);
  await setupLibrary(app, 'Elsewhere');
  expect(create).toHaveBeenCalledTimes(1);
  const [path, text] = create.mock.calls[0] as [string, string];
  expect(path).toBe('Books/Kindle Library.base');
  const config = parseYaml(text) as { views: { name: string }[] };
  expect(config.views.map((view) => view.name)).toEqual([
    'All books',
    'Bookshelf',
    'Recently highlighted',
    'Most highlighted',
    'By author',
    'By genre',
    'Highest rated',
    'Recently published',
  ]);
});

it('groups and sorts metadata without excluding older notes from the main library', async () => {
  const { app, create } = vault();
  await getOrCreateLibrary(app, '/');
  const [, text] = create.mock.calls[0] as [string, string];
  const config = parseYaml(text) as { views: { name: string }[] };
  const view = (name: string) => config.views.find((v) => v.name === name);
  expect(view('All books')).not.toHaveProperty('filters');
  expect(view('By author')).toMatchObject({ groupBy: { property: 'formula.Author' } });
  expect(view('By genre')).toMatchObject({ groupBy: { property: 'formula.Genre' } });
  for (const [name, property] of [
    ['Highest rated', 'formula.Rating'],
    ['Recently published', 'formula.Year'],
  ]) {
    expect(view(name)).toMatchObject({
      filters: { and: [property + ' != null'] },
      sort: [{ property, direction: 'DESC' }],
    });
  }
});

it('reuses an existing Base without writing to it', async () => {
  const { app, create, getFileByPath } = vault();
  const file = { path: 'Kindle Library.base' };
  getFileByPath.mockReturnValue(file);
  await setupLibrary(app, '/');
  expect(await getOrCreateLibrary(app, '/')).toBe(file);
  expect(getFileByPath).toHaveBeenCalledWith(file.path);
  expect(create).not.toHaveBeenCalled();
  expect(get(settingsStore).createLibraryOnFirstBook).toBe(false);
});

it('leaves setup manual if Bases is disabled or missing at the first import', async () => {
  const { app, create } = vault(null);
  await setupLibrary(app, '/');
  expect(create).not.toHaveBeenCalled();
  expect(get(settingsStore).createLibraryOnFirstBook).toBe(false);
});

it('does not fail a saved book or retry on every book when creation fails', async () => {
  const { app, create } = vault();
  create.mockRejectedValue(new Error('Path occupied'));
  await setupLibrary(app, '/');
  await setupLibrary(app, '/');
  expect(Notice).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledTimes(1);
});
