import { TFile, TFolder, Vault } from 'obsidian';

import { createChildFolder, isVaultFolder, matchingFolders, parentPath } from './folders';

jest.mock(
  'obsidian',
  () => ({
    TFile: class {},
    TFolder: class {},
  }),
  { virtual: true }
);

const paths = ['/', 'Books', 'Books/Kindle', 'Old', 'Old/Books', 'Old/Books/Kindle'];

it('browses one level at a time, and goes up to the root', () => {
  expect(matchingFolders(paths, '/', '')).toEqual(['Books', 'Old']);
  expect(matchingFolders(paths, 'Old', '  ')).toEqual(['Old/Books']);
  expect(matchingFolders(paths, 'Books/Kindle', '')).toEqual([]);
  expect(parentPath('Old/Books/Kindle')).toBe('Old/Books');
  expect(parentPath('Books')).toBe('/');
  expect(parentPath('/')).toBe('/');
});

it('searches full paths across the vault, including similarly named folders', () => {
  expect(matchingFolders(paths, 'Books', 'books/KINDLE ')).toEqual([
    'Books/Kindle',
    'Old/Books/Kindle',
  ]);
  expect(matchingFolders(paths, 'Old', 'missing')).toEqual([]);
});

const createFolder = jest.fn();
const vault = {
  getAbstractFileByPath: (path: string) => {
    if (paths.includes(path)) return new TFolder();
    if (path === 'Books/Notes.md') return new TFile();
    return null;
  },
  createFolder,
} as unknown as Vault;

beforeEach(() => createFolder.mockReset());

it('checks that the destination still exists and is a folder', () => {
  expect(isVaultFolder(vault, '/')).toBe(true);
  expect(isVaultFolder(vault, 'Books')).toBe(true);
  expect(isVaultFolder(vault, 'Books/Notes.md')).toBe(false);
  expect(isVaultFolder(vault, 'Deleted')).toBe(false);
});

it('creates a single child, using vault-relative paths at any depth', async () => {
  await expect(createChildFolder(vault, '/', 'Highlights')).resolves.toBe('Highlights');
  await expect(createChildFolder(vault, 'Old/Books', ' 読書 2026 ')).resolves.toBe(
    'Old/Books/読書 2026'
  );
  expect(createFolder.mock.calls).toEqual([['Highlights'], ['Old/Books/読書 2026']]);
});

it.each([
  '',
  '  ',
  '.',
  '..',
  '.obsidian',
  '../Notes',
  'a/b',
  'a\\b',
  'x:y',
  'CON',
  'a.',
  '[b]',
])('rejects invalid folder name %j before writing', async (name) => {
  await expect(createChildFolder(vault, '/', name)).rejects.toThrow('folder name');
  expect(createFolder).not.toHaveBeenCalled();
});

it('prevents file and folder collisions and checks the parent again before creating', async () => {
  for (const name of ['Kindle', 'Notes.md']) {
    await expect(createChildFolder(vault, 'Books', name)).rejects.toThrow('already exists');
  }
  await expect(createChildFolder(vault, 'Deleted', 'Kindle')).rejects.toThrow('parent');
  expect(createFolder).not.toHaveBeenCalled();
});

it('reports a vault write failure without exposing the local filesystem path', async () => {
  createFolder.mockRejectedValueOnce(new Error('permission denied in /user/vault'));
  await expect(createChildFolder(vault, '/', 'New')).rejects.toThrow(
    'Could not create this folder. Check the name and vault permissions.'
  );
});
