import { TFolder, Vault } from 'obsidian';
import sanitize from 'sanitize-filename';

export function isVaultFolder(vault: Vault, path: string): boolean {
  return path === '/' || vault.getAbstractFileByPath(path) instanceof TFolder;
}

export function parentPath(path: string): string {
  return path.substring(0, path.lastIndexOf('/')) || '/';
}

export function matchingFolders(paths: string[], current: string, search: string): string[] {
  const query = search.trim().toLowerCase();
  return paths.filter(
    (path) =>
      path !== '/' &&
      (query ? path.toLowerCase().includes(query) : parentPath(path) === current)
  );
}

export async function createChildFolder(
  vault: Vault,
  parent: string,
  input: string
): Promise<string> {
  const name = input.trim();
  if (!name) throw new Error('Enter a folder name.');
  if (name.startsWith('.') || sanitize(name) !== name || /[#^[\]]/.test(name)) {
    throw new Error(
      'Use a single valid folder name without a leading dot or path separators.'
    );
  }
  if (!isVaultFolder(vault, parent)) {
    throw new Error('The parent folder no longer exists. Choose another folder.');
  }

  const path = parent === '/' ? name : `${parent}/${name}`;
  if (vault.getAbstractFileByPath(path)) {
    throw new Error('A file or folder with this name already exists here.');
  }
  try {
    await vault.createFolder(path);
  } catch {
    throw new Error('Could not create this folder. Check the name and vault permissions.');
  }
  return path;
}
