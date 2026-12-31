import { TFolder, Vault } from 'obsidian';

import { highlightsFolderPaths } from './highlightsFolderPaths';

jest.mock(
  'obsidian',
  () => ({
    TFolder: class {},
  }),
  { virtual: true }
);

const folder = (path: string): TFolder => Object.assign(new TFolder(), { path });

it('lists full paths at any depth, including the vault root and folders with the same name', () => {
  const root = folder('/');
  const vault = {
    getRoot: () => root,
    getAllFolders: () => [
      folder('lit/Highlights/Kindle/2026'),
      folder('lit/Highlights/Kindle'),
      folder('other/Kindle'),
      folder('other'),
      folder('lit/Highlights'),
      folder('lit'),
    ],
  } as unknown as Vault;

  expect(highlightsFolderPaths(vault)).toEqual([
    '/',
    'lit',
    'lit/Highlights',
    'lit/Highlights/Kindle',
    'lit/Highlights/Kindle/2026',
    'other',
    'other/Kindle',
  ]);
});

it('offers the vault root even when there are no loaded folders', () => {
  const vault = {
    getRoot: () => folder('/'),
    getAllFolders: () => [],
  } as unknown as Vault;

  expect(highlightsFolderPaths(vault)).toEqual(['/']);
});
