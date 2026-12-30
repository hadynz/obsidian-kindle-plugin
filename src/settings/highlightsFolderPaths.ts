import { TFolder, Vault } from 'obsidian';

export const highlightsFolderPaths = (vault: Vault): string[] => {
  const rootPath = vault.getRoot().path;
  const folders = vault
    .getAllLoadedFiles()
    .filter((file) => file instanceof TFolder && file.path !== rootPath)
    .map((folder) => folder.path)
    .sort();

  return [rootPath, ...folders];
};
