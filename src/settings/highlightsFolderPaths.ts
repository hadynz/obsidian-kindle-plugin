import type { Vault } from 'obsidian';

export const highlightsFolderPaths = (vault: Vault): string[] => {
  const folders = vault
    .getAllFolders(false)
    .map((folder) => folder.path)
    .sort();
  return [vault.getRoot().path, ...folders];
};
